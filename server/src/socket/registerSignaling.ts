import type { Server, Socket } from 'socket.io';
import type { ServerConfig } from '../config/env.ts';
import { FixedWindowRateLimiter } from '../middleware/rateLimiter.ts';
import type { SessionStore } from '../services/sessionStore.ts';
import type {
  AckResponse,
  PeerDisconnectedNotice,
  ReceiverRequestedNotice,
  SessionApprovedNotice,
  SessionCreatedPayload,
  SessionJoinedPayload,
  SessionRejectedNotice,
} from '../types/signaling.ts';
import { maskCode, type StructuredLogger } from '../utils/logger.ts';
import {
  normalizeCodeInput,
  validateAnswerPayload,
  validateAuthToken,
  validateDeviceSummary,
  validateFileMetadataList,
  validateIceCandidatePayload,
  validateOfferPayload,
} from '../utils/validators.ts';

function getSocketIp(socket: Socket): string {
  const forwarded = socket.handshake.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim().length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return socket.handshake.address || 'unknown';
}

function safeAck<T>(ack: unknown, response: AckResponse<T>): void {
  if (typeof ack === 'function') {
    (ack as (res: AckResponse<T>) => void)(response);
  }
}

export function registerSignalingHandlers(
  io: Server,
  sessionStore: SessionStore,
  config: ServerConfig,
  logger: StructuredLogger,
): { pruneRateLimiters: () => void } {
  const connectionsByIp = new Map<string, number>();
  const joinLimiterByIp = new FixedWindowRateLimiter(
    60 * 1000,
    config.socketMaxJoinAttemptsPerMin,
  );
  const eventLimiterBySocket = new FixedWindowRateLimiter(
    60 * 1000,
    config.socketMaxEventsPerMin,
  );

  io.use((socket, next) => {
    const ip = getSocketIp(socket);
    const currentCount = connectionsByIp.get(ip) ?? 0;
    if (currentCount >= config.socketMaxConnectionsPerIp) {
      logger.warn('socket.connection_rejected', { reason: 'max_connections_per_ip' });
      next(new Error('Too many concurrent signaling connections from this address.'));
      return;
    }
    connectionsByIp.set(ip, currentCount + 1);
    next();
  });

  io.on('connection', (socket) => {
    const clientIp = getSocketIp(socket);
    logger.info('socket.connected', { activeSockets: io.engine.clientsCount });

    const allowEvent = (): boolean => {
      const check = eventLimiterBySocket.consume(socket.id);
      if (!check.allowed) {
        logger.warn('socket.rate_limited', { event: 'general_events' });
      }
      return check.allowed;
    };

    socket.on('session:create', (payload: unknown, ack?: unknown) => {
      if (!allowEvent()) {
        safeAck(ack, {
          ok: false,
          error: { code: 'RATE_LIMITED', message: 'Too many requests. Please wait a moment.' },
        });
        return;
      }

      const rawObj =
        payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const rawFiles = rawObj.files;
      const senderDevice = validateDeviceSummary(rawObj.device);
      const fileCheck = validateFileMetadataList(rawFiles);
      if (!fileCheck.valid) {
        safeAck(ack, {
          ok: false,
          error: { code: 'INVALID_METADATA', message: fileCheck.message },
        });
        return;
      }

      try {
        const { session, replacedPreviousCode } = sessionStore.createSession(
          socket.id,
          fileCheck.files,
          senderDevice,
        );

        if (replacedPreviousCode) {
          void socket.leave(`session:${replacedPreviousCode}`);
          logger.info('session.replaced', {
            previousCode: maskCode(replacedPreviousCode),
            activeSessions: sessionStore.activeSessionCount,
          });
        }

        void socket.join(`session:${session.code}`);

        logger.info('session.created', {
          code: maskCode(session.code),
          fileCount: session.files.length,
          activeSessions: sessionStore.activeSessionCount,
        });

        const responseData: SessionCreatedPayload = {
          code: session.code,
          authToken: session.senderAuthToken,
          expiresAt: session.expiresAt,
          ttlMs: config.sessionTtlMs,
          note: 'Transfer code coordinates signaling only; sender approval and WebRTC negotiation establish peer access.',
        };
        safeAck(ack, { ok: true, data: responseData });
      } catch (err) {
        logger.error('session.create_failed', {
          message: err instanceof Error ? err.message : 'Unknown error',
        });
        safeAck(ack, {
          ok: false,
          error: {
            code: 'SESSION_CREATE_FAILED',
            message: 'Unable to create transfer session right now.',
          },
        });
      }
    });

    socket.on('session:join', (payload: unknown, ack?: unknown) => {
      if (!allowEvent()) {
        safeAck(ack, {
          ok: false,
          error: { code: 'RATE_LIMITED', message: 'Too many requests. Please wait a moment.' },
        });
        return;
      }

      const joinLimit = joinLimiterByIp.consume(clientIp);
      if (!joinLimit.allowed) {
        logger.warn('session.join_rate_limited', {
          retryAfterSeconds: joinLimit.retryAfterSeconds,
        });
        safeAck(ack, {
          ok: false,
          error: {
            code: 'RATE_LIMITED',
            message: `Too many join attempts. Try again in ${joinLimit.retryAfterSeconds}s.`,
          },
        });
        return;
      }

      const joinObj =
        payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const rawCode = joinObj.code;
      const receiverDevice = validateDeviceSummary(joinObj.device);
      const code = normalizeCodeInput(rawCode);
      if (!code) {
        safeAck(ack, {
          ok: false,
          error: {
            code: 'INVALID_CODE',
            message: 'Transfer code must be 8 uppercase alphanumeric characters.',
          },
        });
        return;
      }

      const result = sessionStore.joinSession(code, socket.id, receiverDevice);
      if (!result.ok) {
        logger.info('session.join_rejected', {
          code: maskCode(code),
          reason: result.code,
        });
        safeAck(ack, {
          ok: false,
          error: { code: result.code, message: result.message },
        });
        return;
      }

      const { session, receiverAuthToken } = result;
      void socket.join(`session:${session.code}`);

      // Notify sender to explicitly approve or reject this peer before signaling begins
      const requestNotice: ReceiverRequestedNotice = {
        code: session.code,
        requestedAt: Date.now(),
        receiverDevice: session.receiverDevice,
        note: 'A receiver requested to join this session. Approve to authorize WebRTC negotiation.',
      };
      io.to(session.senderSocketId).emit('session:receiver-requested', requestNotice);

      logger.info('session.receiver_pending_approval', {
        code: maskCode(session.code),
        activeSessions: sessionStore.activeSessionCount,
      });

      const joinedData: SessionJoinedPayload = {
        code: session.code,
        authToken: receiverAuthToken,
        role: 'receiver',
        status: session.status,
        files: session.files,
        senderDevice: session.senderDevice,
        expiresAt: session.expiresAt,
        note: 'Awaiting sender authorization before establishing peer connection.',
      };
      safeAck(ack, { ok: true, data: joinedData });
    });

    socket.on('session:approve', (payload: unknown, ack?: unknown) => {
      if (!allowEvent()) {
        safeAck(ack, {
          ok: false,
          error: { code: 'RATE_LIMITED', message: 'Rate limit exceeded.' },
        });
        return;
      }

      const obj = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const code = normalizeCodeInput(obj.code);
      const authToken = validateAuthToken(obj.authToken);
      if (!code || !authToken) {
        safeAck(ack, {
          ok: false,
          error: { code: 'UNAUTHORIZED', message: 'Valid code and session authorization token required.' },
        });
        return;
      }

      const approval = sessionStore.approveReceiver(code, socket.id, authToken);
      if (!approval.ok) {
        logger.warn('session.approve_denied', { code: maskCode(code) });
        safeAck(ack, {
          ok: false,
          error: { code: 'UNAUTHORIZED', message: approval.message },
        });
        return;
      }

      const approvedNotice: SessionApprovedNotice = {
        code,
        approvedAt: Date.now(),
        expiresAt: approval.expiresAt,
      };
      io.to(approval.receiverSocketId).emit('session:approved', approvedNotice);

      logger.info('session.approved', { code: maskCode(code) });
      safeAck(ack, { ok: true, data: approvedNotice });
    });

    socket.on('session:reject', (payload: unknown, ack?: unknown) => {
      if (!allowEvent()) {
        safeAck(ack, {
          ok: false,
          error: { code: 'RATE_LIMITED', message: 'Rate limit exceeded.' },
        });
        return;
      }

      const obj = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const code = normalizeCodeInput(obj.code);
      const authToken = validateAuthToken(obj.authToken);
      if (!code || !authToken) {
        safeAck(ack, {
          ok: false,
          error: { code: 'UNAUTHORIZED', message: 'Valid code and session authorization token required.' },
        });
        return;
      }

      const rejection = sessionStore.rejectReceiver(code, socket.id, authToken);
      if (!rejection.ok) {
        safeAck(ack, {
          ok: false,
          error: { code: 'UNAUTHORIZED', message: rejection.message },
        });
        return;
      }

      const rejectedNotice: SessionRejectedNotice = {
        code,
        reason: 'The sender declined this connection request.',
      };
      io.to(rejection.rejectedReceiverSocketId).emit('session:rejected', rejectedNotice);
      const receiverSocket = io.sockets.sockets.get(rejection.rejectedReceiverSocketId);
      void receiverSocket?.leave(`session:${code}`);

      logger.info('session.rejected', { code: maskCode(code) });
      safeAck(ack, { ok: true });
    });

    socket.on('signal:offer', (payload: unknown, ack?: unknown) => {
      if (!allowEvent()) {
        safeAck(ack, {
          ok: false,
          error: { code: 'RATE_LIMITED', message: 'Signaling rate limit exceeded.' },
        });
        return;
      }

      const check = validateOfferPayload(payload);
      if (!check.valid) {
        safeAck(ack, {
          ok: false,
          error: { code: 'INVALID_SIGNAL', message: check.message },
        });
        return;
      }

      const auth = sessionStore.getAuthorizedRelayTarget(
        check.data.code,
        socket.id,
        check.data.authToken,
      );
      if (!auth.ok || auth.fromRole !== 'sender') {
        safeAck(ack, {
          ok: false,
          error: {
            code: 'UNAUTHORIZED_SIGNAL',
            message: auth.ok ? 'Only the authorized sender can dispatch an offer.' : auth.message,
          },
        });
        return;
      }

      io.to(auth.targetSocketId).emit('signal:offer', {
        code: check.data.code,
        sdp: check.data.sdp,
      });
      safeAck(ack, { ok: true });
    });

    socket.on('signal:answer', (payload: unknown, ack?: unknown) => {
      if (!allowEvent()) {
        safeAck(ack, {
          ok: false,
          error: { code: 'RATE_LIMITED', message: 'Signaling rate limit exceeded.' },
        });
        return;
      }

      const check = validateAnswerPayload(payload);
      if (!check.valid) {
        safeAck(ack, {
          ok: false,
          error: { code: 'INVALID_SIGNAL', message: check.message },
        });
        return;
      }

      const auth = sessionStore.getAuthorizedRelayTarget(
        check.data.code,
        socket.id,
        check.data.authToken,
      );
      if (!auth.ok || auth.fromRole !== 'receiver') {
        safeAck(ack, {
          ok: false,
          error: {
            code: 'UNAUTHORIZED_SIGNAL',
            message: auth.ok ? 'Only the authorized receiver can dispatch an answer.' : auth.message,
          },
        });
        return;
      }

      io.to(auth.targetSocketId).emit('signal:answer', {
        code: check.data.code,
        sdp: check.data.sdp,
      });
      safeAck(ack, { ok: true });
    });

    socket.on('signal:ice-candidate', (payload: unknown, ack?: unknown) => {
      if (!allowEvent()) {
        safeAck(ack, {
          ok: false,
          error: { code: 'RATE_LIMITED', message: 'Signaling rate limit exceeded.' },
        });
        return;
      }

      const check = validateIceCandidatePayload(payload);
      if (!check.valid) {
        safeAck(ack, {
          ok: false,
          error: { code: 'INVALID_SIGNAL', message: check.message },
        });
        return;
      }

      const auth = sessionStore.getAuthorizedRelayTarget(
        check.data.code,
        socket.id,
        check.data.authToken,
      );
      if (!auth.ok) {
        safeAck(ack, {
          ok: false,
          error: { code: 'UNAUTHORIZED_SIGNAL', message: auth.message },
        });
        return;
      }

      io.to(auth.targetSocketId).emit('signal:ice-candidate', {
        code: check.data.code,
        candidate: check.data.candidate,
      });
      safeAck(ack, { ok: true });
    });

    const handleLeaveOrDisconnect = (
      reason: string,
      code: string | null = null,
      authToken: string | null = null,
    ) => {
      const outcome =
        code !== null || authToken !== null
          ? sessionStore.verifyMembershipAndLeave(code, socket.id, authToken)
          : sessionStore.handleDisconnect(socket.id);
      if (!outcome) return;

      void socket.leave(`session:${outcome.code}`);

      if (outcome.notifySocketId) {
        const notice: PeerDisconnectedNotice = {
          code: outcome.code,
          disconnectedRole: outcome.disconnectedRole,
          reason:
            outcome.disconnectedRole === 'sender'
              ? 'Sender closed the transfer session.'
              : 'Receiver disconnected from the transfer session.',
        };
        io.to(outcome.notifySocketId).emit('session:peer-disconnected', notice);

        if (outcome.sessionClosed) {
          const peerSocket = io.sockets.sockets.get(outcome.notifySocketId);
          void peerSocket?.leave(`session:${outcome.code}`);
        }
      }

      logger.info('session.peer_disconnected', {
        code: maskCode(outcome.code),
        role: outcome.disconnectedRole,
        sessionClosed: outcome.sessionClosed,
        reason,
        activeSessions: sessionStore.activeSessionCount,
      });
    };

    socket.on('session:leave', (payload: unknown, ack?: unknown) => {
      const obj = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const code = normalizeCodeInput(obj.code);
      const authToken = validateAuthToken(obj.authToken);
      handleLeaveOrDisconnect('client_left', code, authToken);
      safeAck(ack, { ok: true });
    });

    socket.on('disconnect', (reason) => {
      const count = connectionsByIp.get(clientIp) ?? 1;
      if (count <= 1) {
        connectionsByIp.delete(clientIp);
      } else {
        connectionsByIp.set(clientIp, count - 1);
      }

      handleLeaveOrDisconnect(reason);
      logger.info('socket.disconnected', {
        reason,
        activeSockets: io.engine.clientsCount,
      });
    });

    socket.on('error', (err) => {
      logger.error('socket.error', {
        message: err instanceof Error ? err.message : 'Unknown socket error',
      });
    });
  });

  return {
    pruneRateLimiters: () => {
      joinLimiterByIp.pruneExpired();
      eventLimiterBySocket.pruneExpired();
    },
  };
}
