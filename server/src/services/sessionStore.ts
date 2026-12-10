import crypto from 'node:crypto';
import type {
  FileMetadataSummary,
  PeerDeviceSummary,
  PeerRole,
  TransferSession,
} from '../types/signaling.ts';
import { generateUniqueTransferCode } from '../utils/codeGenerator.ts';

export type JoinSessionResult =
  | { ok: true; session: TransferSession; receiverAuthToken: string }
  | {
      ok: false;
      code: 'NOT_FOUND_OR_EXPIRED' | 'SAME_SOCKET' | 'SESSION_LOCKED';
      message: string;
    };

export interface DisconnectOutcome {
  code: string;
  disconnectedRole: PeerRole;
  notifySocketId: string | null;
  sessionClosed: boolean;
}

export interface ExpiredSessionRecord {
  code: string;
  participantSocketIds: string[];
}

function generateAuthToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

function tokensMatch(expected: string | null, provided: string | null | undefined): boolean {
  if (!expected || !provided) return false;
  const expectedBuf = Buffer.from(expected, 'utf8');
  const providedBuf = Buffer.from(provided, 'utf8');
  if (expectedBuf.length !== providedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

export class SessionStore {
  private readonly sessions = new Map<string, TransferSession>();
  private readonly socketToCode = new Map<string, string>();
  private readonly sessionTtlMs: number;

  constructor(sessionTtlMs: number) {
    this.sessionTtlMs = sessionTtlMs;
  }

  public get activeSessionCount(): number {
    return this.sessions.size;
  }

  public get activeSocketCount(): number {
    return this.socketToCode.size;
  }

  public createSession(
    senderSocketId: string,
    files: FileMetadataSummary[],
    senderDevice: PeerDeviceSummary | null = null,
    now = Date.now(),
  ): { session: TransferSession; replacedPreviousCode: string | null } {
    let replacedPreviousCode: string | null = null;
    if (this.socketToCode.has(senderSocketId)) {
      const outcome = this.handleDisconnect(senderSocketId, now);
      replacedPreviousCode = outcome?.code ?? null;
    }

    const code = generateUniqueTransferCode((candidate) => this.sessions.has(candidate));
    const session: TransferSession = {
      code,
      status: 'waiting',
      senderSocketId,
      senderAuthToken: generateAuthToken(),
      senderDevice,
      receiverSocketId: null,
      receiverAuthToken: null,
      receiverDevice: null,
      files,
      createdAt: now,
      lastActivityAt: now,
      expiresAt: now + this.sessionTtlMs,
    };

    this.sessions.set(code, session);
    this.socketToCode.set(senderSocketId, code);

    return { session, replacedPreviousCode };
  }

  public joinSession(
    code: string,
    receiverSocketId: string,
    receiverDevice: PeerDeviceSummary | null = null,
    now = Date.now(),
  ): JoinSessionResult {
    const session = this.sessions.get(code);
    if (!session || now >= session.expiresAt) {
      if (session) {
        this.deleteSession(code);
      }
      return {
        ok: false,
        code: 'NOT_FOUND_OR_EXPIRED',
        message: 'Transfer code is invalid or has expired.',
      };
    }

    if (session.senderSocketId === receiverSocketId) {
      return {
        ok: false,
        code: 'SAME_SOCKET',
        message: 'Sender cannot join their own transfer session as a receiver.',
      };
    }

    // Lock existing sessions once a receiver is already paired or pending approval
    if (session.status !== 'waiting' || session.receiverSocketId !== null) {
      return {
        ok: false,
        code: 'SESSION_LOCKED',
        message: 'This transfer session is already paired or awaiting approval.',
      };
    }

    const priorCode = this.socketToCode.get(receiverSocketId);
    if (priorCode && priorCode !== code) {
      this.handleDisconnect(receiverSocketId, now);
    }

    const receiverAuthToken = generateAuthToken();
    session.status = 'pending_approval';
    session.receiverSocketId = receiverSocketId;
    session.receiverAuthToken = receiverAuthToken;
    session.receiverDevice = receiverDevice;
    session.lastActivityAt = now;
    session.expiresAt = now + this.sessionTtlMs;
    this.socketToCode.set(receiverSocketId, code);

    return { ok: true, session, receiverAuthToken };
  }

  public approveReceiver(
    code: string,
    senderSocketId: string,
    authToken: string,
    now = Date.now(),
  ): { ok: true; receiverSocketId: string; expiresAt: number } | { ok: false; message: string } {
    const session = this.sessions.get(code);
    if (!session || now >= session.expiresAt) {
      if (session) this.deleteSession(code);
      return { ok: false, message: 'Transfer session is unavailable or has expired.' };
    }

    if (
      session.senderSocketId !== senderSocketId ||
      !tokensMatch(session.senderAuthToken, authToken)
    ) {
      return { ok: false, message: 'Unauthorized session approval attempt.' };
    }

    if (!session.receiverSocketId || session.status !== 'pending_approval') {
      return { ok: false, message: 'No pending receiver is awaiting approval.' };
    }

    session.status = 'active';
    session.lastActivityAt = now;
    session.expiresAt = now + this.sessionTtlMs;

    return { ok: true, receiverSocketId: session.receiverSocketId, expiresAt: session.expiresAt };
  }

  public rejectReceiver(
    code: string,
    senderSocketId: string,
    authToken: string,
    now = Date.now(),
  ): { ok: true; rejectedReceiverSocketId: string } | { ok: false; message: string } {
    const session = this.sessions.get(code);
    if (!session || now >= session.expiresAt) {
      if (session) this.deleteSession(code);
      return { ok: false, message: 'Transfer session is unavailable or has expired.' };
    }

    if (
      session.senderSocketId !== senderSocketId ||
      !tokensMatch(session.senderAuthToken, authToken)
    ) {
      return { ok: false, message: 'Unauthorized session rejection attempt.' };
    }

    if (!session.receiverSocketId) {
      return { ok: false, message: 'No receiver is connected to reject.' };
    }

    const rejectedSocketId = session.receiverSocketId;
    if (this.socketToCode.get(rejectedSocketId) === code) {
      this.socketToCode.delete(rejectedSocketId);
    }

    session.receiverSocketId = null;
    session.receiverAuthToken = null;
    session.receiverDevice = null;
    session.status = 'waiting';
    session.lastActivityAt = now;
    session.expiresAt = now + this.sessionTtlMs;

    return { ok: true, rejectedReceiverSocketId: rejectedSocketId };
  }

  public getAuthorizedRelayTarget(
    code: string,
    callerSocketId: string,
    authToken: string,
    now = Date.now(),
  ): { ok: true; targetSocketId: string; fromRole: PeerRole } | { ok: false; message: string } {
    const session = this.sessions.get(code);
    if (!session || now >= session.expiresAt) {
      if (session) {
        this.deleteSession(code);
      }
      return { ok: false, message: 'Transfer session is unavailable or has expired.' };
    }

    // Never treat the transfer code alone as authorization: require active status + matching socket + authToken
    if (session.status !== 'active') {
      return { ok: false, message: 'Transfer session has not been approved yet.' };
    }

    if (
      session.senderSocketId === callerSocketId &&
      tokensMatch(session.senderAuthToken, authToken)
    ) {
      if (!session.receiverSocketId) {
        return { ok: false, message: 'No receiver is currently connected to this session.' };
      }
      session.lastActivityAt = now;
      session.expiresAt = now + this.sessionTtlMs;
      return { ok: true, targetSocketId: session.receiverSocketId, fromRole: 'sender' };
    }

    if (
      session.receiverSocketId === callerSocketId &&
      tokensMatch(session.receiverAuthToken, authToken)
    ) {
      session.lastActivityAt = now;
      session.expiresAt = now + this.sessionTtlMs;
      return { ok: true, targetSocketId: session.senderSocketId, fromRole: 'receiver' };
    }

    return { ok: false, message: 'Unauthorized signaling attempt for this session.' };
  }

  public verifyMembershipAndLeave(
    code: string | null,
    socketId: string,
    authToken: string | null,
    now = Date.now(),
  ): DisconnectOutcome | null {
    if (!code || !authToken) {
      return this.handleDisconnect(socketId, now);
    }
    const session = this.sessions.get(code);
    if (!session) return null;

    const isSender =
      session.senderSocketId === socketId && tokensMatch(session.senderAuthToken, authToken);
    const isReceiver =
      session.receiverSocketId === socketId && tokensMatch(session.receiverAuthToken, authToken);
    if (!isSender && !isReceiver) {
      return null;
    }

    return this.handleDisconnect(socketId, now);
  }

  public handleDisconnect(
    socketId: string,
    now = Date.now(),
  ): DisconnectOutcome | null {
    const code = this.socketToCode.get(socketId);
    if (!code) return null;

    this.socketToCode.delete(socketId);
    const session = this.sessions.get(code);
    if (!session) return null;

    if (session.senderSocketId === socketId) {
      const receiverSocketId = session.receiverSocketId;
      this.deleteSession(code);
      return {
        code,
        disconnectedRole: 'sender',
        notifySocketId: receiverSocketId,
        sessionClosed: true,
      };
    }

    if (session.receiverSocketId === socketId) {
      session.receiverSocketId = null;
      session.receiverAuthToken = null;
      session.receiverDevice = null;
      session.status = 'waiting';
      session.lastActivityAt = now;
      session.expiresAt = now + this.sessionTtlMs;
      return {
        code,
        disconnectedRole: 'receiver',
        notifySocketId: session.senderSocketId,
        sessionClosed: false,
      };
    }

    return null;
  }

  public purgeExpiredSessions(now = Date.now()): ExpiredSessionRecord[] {
    const expired: ExpiredSessionRecord[] = [];
    for (const [code, session] of this.sessions.entries()) {
      if (now >= session.expiresAt) {
        const participantSocketIds: string[] = [session.senderSocketId];
        if (session.receiverSocketId) {
          participantSocketIds.push(session.receiverSocketId);
        }
        this.deleteSession(code);
        expired.push({ code, participantSocketIds });
      }
    }
    return expired;
  }

  public clearAll(): void {
    this.sessions.clear();
    this.socketToCode.clear();
  }

  private deleteSession(code: string): void {
    const session = this.sessions.get(code);
    if (!session) return;
    if (this.socketToCode.get(session.senderSocketId) === code) {
      this.socketToCode.delete(session.senderSocketId);
    }
    if (
      session.receiverSocketId &&
      this.socketToCode.get(session.receiverSocketId) === code
    ) {
      this.socketToCode.delete(session.receiverSocketId);
    }
    this.sessions.delete(code);
  }
}
