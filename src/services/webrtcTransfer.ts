import type { Socket } from 'socket.io-client';
import type {
  CompletedReceivedFile,
  IncomingFileItem,
  ReceiveConnectionState,
  SendTransferPhase,
  StagedFile,
  TransferProgressMetrics,
} from '../types/transfer';
import { getFileExtension } from '../utils/formatters';
import {
  createSignalingSocket,
  emitWithAck,
  fetchIceServers,
} from './signalingClient';

const CHUNK_SIZE_BYTES = 64 * 1024; // 64 KB safe across WebRTC SCTP implementations
const BUFFERED_AMOUNT_LOW_THRESHOLD = 256 * 1024; // 256 KB
const MAX_BUFFERED_AMOUNT = 1024 * 1024; // 1 MB high-water mark
const SPEED_WINDOW_MS = 800;

type DataChannelControlMessage =
  | {
      type: 'manifest';
      totalBytes: number;
      files: Array<{ index: number; name: string; size: number; mimeType: string }>;
    }
  | { type: 'accept' }
  | { type: 'file-start'; index: number; name: string; size: number; mimeType: string }
  | { type: 'file-end'; index: number }
  | { type: 'file-ack'; index: number }
  | { type: 'transfer-complete' }
  | { type: 'cancel'; reason: string };

function isSocketConnectedPromise(socket: Socket, timeoutMs = 8000): Promise<void> {
  if (socket.connected) return Promise.resolve();
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('Timed out connecting to signaling server.'));
    }, timeoutMs);

    const onConnect = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve();
    };

    const onError = (err: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(err.message || 'Unable to reach signaling server.'));
    };

    const cleanup = () => {
      window.clearTimeout(timer);
      socket.off('connect', onConnect);
      socket.off('connect_error', onError);
    };

    socket.on('connect', onConnect);
    socket.on('connect_error', onError);
  });
}

function waitForDataChannelDrain(
  channel: RTCDataChannel,
  isCancelled: () => boolean,
): Promise<void> {
  if (channel.bufferedAmount < MAX_BUFFERED_AMOUNT) {
    return Promise.resolve();
  }

  return new Promise((resolve, reject) => {
    let settled = false;

    const cleanup = () => {
      channel.removeEventListener('bufferedamountlow', onLow);
      channel.removeEventListener('close', onClose);
      channel.removeEventListener('error', onError);
      window.clearInterval(pollTimer);
    };

    const finish = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve();
    };

    const fail = (reason: string) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(reason));
    };

    const onLow = () => {
      if (isCancelled()) {
        fail('Transfer cancelled.');
        return;
      }
      if (channel.bufferedAmount < MAX_BUFFERED_AMOUNT) {
        finish();
      }
    };

    const onClose = () => fail('DataChannel closed during backpressure wait.');
    const onError = () => fail('DataChannel encountered an error while draining buffer.');

    // Fallback poll in case a browser misses a bufferedamountlow event under heavy load
    const pollTimer = window.setInterval(() => {
      if (isCancelled()) {
        fail('Transfer cancelled.');
        return;
      }
      if (channel.readyState !== 'open') {
        fail('DataChannel is no longer open.');
        return;
      }
      if (channel.bufferedAmount <= BUFFERED_AMOUNT_LOW_THRESHOLD) {
        finish();
      }
    }, 100);

    channel.addEventListener('bufferedamountlow', onLow);
    channel.addEventListener('close', onClose);
    channel.addEventListener('error', onError);
  });
}

function triggerBrowserBlobDownload(blob: Blob, fileName: string): void {
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = fileName;
  anchor.rel = 'noopener';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);

  // Release temporary Object URL after browser begins streaming the download
  window.setTimeout(() => {
    URL.revokeObjectURL(objectUrl);
  }, 5000);
}

export interface SenderCallbacks {
  onPhaseChange: (phase: SendTransferPhase, message: string) => void;
  onSessionCode: (code: string, expiresAt: number) => void;
  onProgress: (metrics: TransferProgressMetrics) => void;
}

export class SenderTransferController {
  private socket: Socket | null = null;
  private pc: RTCPeerConnection | null = null;
  private dc: RTCDataChannel | null = null;
  private sessionCode: string | null = null;
  private authToken: string | null = null;
  private stagedFiles: StagedFile[] = [];
  private pendingRemoteIce: RTCIceCandidateInit[] = [];
  private cancelled = false;
  private disposed = false;
  private ackResolvers = new Map<number, () => void>();
  private readonly callbacks: SenderCallbacks;

  constructor(callbacks: SenderCallbacks) {
    this.callbacks = callbacks;
  }

  public async startSession(files: StagedFile[]): Promise<void> {
    this.cleanupPeerAndSocket();
    this.cancelled = false;
    this.disposed = false;
    this.stagedFiles = files.filter((f) => Boolean(f.fileRef));

    if (this.stagedFiles.length === 0) {
      this.callbacks.onPhaseChange('failed', 'No readable local file handles found.');
      return;
    }

    this.callbacks.onPhaseChange('creating_session', 'Connecting to signaling server...');

    try {
      const socket = createSignalingSocket();
      this.socket = socket;
      this.bindSocketListeners(socket);

      await isSocketConnectedPromise(socket);
      if (this.disposed) return;

      const metadata = this.stagedFiles.map((f) => ({
        name: f.name,
        size: f.size,
        type: f.type || 'application/octet-stream',
      }));

      const res = await emitWithAck<{
        code: string;
        authToken: string;
        expiresAt: number;
      }>(socket, 'session:create', { files: metadata });

      if (!res.ok || !res.data) {
        throw new Error(res.error?.message || 'Could not create transfer session.');
      }

      this.sessionCode = res.data.code;
      this.authToken = res.data.authToken;
      this.callbacks.onSessionCode(res.data.code, res.data.expiresAt);
      this.callbacks.onPhaseChange(
        'waiting_for_receiver',
        'Share this code or QR link. Waiting for a receiver to request pairing.',
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to start transfer session.';
      this.cleanupPeerAndSocket();
      this.callbacks.onPhaseChange('failed', msg);
    }
  }

  public async approveReceiver(): Promise<void> {
    if (!this.socket || !this.sessionCode || !this.authToken) return;

    this.callbacks.onPhaseChange('connecting', 'Authorizing receiver and initializing WebRTC...');

    const res = await emitWithAck(this.socket, 'session:approve', {
      code: this.sessionCode,
      authToken: this.authToken,
    });

    if (!res.ok) {
      this.callbacks.onPhaseChange(
        'failed',
        res.error?.message || 'Unable to authorize receiver.',
      );
      return;
    }

    await this.initiateWebRTCConnection();
  }

  public async rejectReceiver(): Promise<void> {
    if (!this.socket || !this.sessionCode || !this.authToken) return;

    const res = await emitWithAck(this.socket, 'session:reject', {
      code: this.sessionCode,
      authToken: this.authToken,
    });

    if (res.ok) {
      this.callbacks.onPhaseChange(
        'waiting_for_receiver',
        'Connection request declined. Still waiting for an authorized receiver.',
      );
    }
  }

  public cancelTransfer(reason = 'Sender cancelled the transfer.'): void {
    this.cancelled = true;
    this.rejectPendingAcks();

    if (this.dc && this.dc.readyState === 'open') {
      try {
        const msg: DataChannelControlMessage = { type: 'cancel', reason };
        this.dc.send(JSON.stringify(msg));
      } catch {
        // Ignore send errors while tearing down
      }
    }

    if (this.socket && this.sessionCode && this.authToken) {
      this.socket.emit('session:leave', {
        code: this.sessionCode,
        authToken: this.authToken,
      });
    }

    this.cleanupPeerAndSocket();
    this.callbacks.onPhaseChange('cancelled', reason);
  }

  public dispose(): void {
    this.disposed = true;
    this.cancelled = true;
    this.rejectPendingAcks();
    if (this.socket && this.sessionCode && this.authToken) {
      this.socket.emit('session:leave', {
        code: this.sessionCode,
        authToken: this.authToken,
      });
    }
    this.cleanupPeerAndSocket();
  }

  private bindSocketListeners(socket: Socket): void {
    socket.on('session:receiver-requested', () => {
      if (this.disposed) return;
      this.callbacks.onPhaseChange(
        'pending_approval',
        'A receiver entered your transfer code. Approve to establish the direct WebRTC channel.',
      );
    });

    socket.on(
      'signal:answer',
      async (payload: { code: string; sdp: RTCSessionDescriptionInit }) => {
        if (this.disposed || !this.pc || payload.code !== this.sessionCode) return;
        try {
          await this.pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
          await this.flushPendingIceCandidates();
        } catch (err) {
          this.handleFailure(
            err instanceof Error ? err.message : 'Failed to apply remote WebRTC answer.',
          );
        }
      },
    );

    socket.on(
      'signal:ice-candidate',
      async (payload: { code: string; candidate: RTCIceCandidateInit }) => {
        if (this.disposed || !this.pc || payload.code !== this.sessionCode) return;
        try {
          if (this.pc.remoteDescription) {
            await this.pc.addIceCandidate(new RTCIceCandidate(payload.candidate));
          } else {
            this.pendingRemoteIce.push(payload.candidate);
          }
        } catch {
          // Ignore malformed/late ICE candidates safely
        }
      },
    );

    socket.on('session:peer-disconnected', (notice: { reason?: string }) => {
      if (this.disposed) return;
      this.cancelled = true;
      this.rejectPendingAcks();
      this.cleanupPeerOnly();
      this.callbacks.onPhaseChange(
        'waiting_for_receiver',
        notice?.reason || 'Receiver disconnected. You can wait for another peer or cancel.',
      );
    });

    socket.on('session:expired', (notice: { reason?: string }) => {
      if (this.disposed) return;
      this.handleFailure(notice?.reason || 'Transfer session expired due to inactivity.');
    });

    socket.on('disconnect', () => {
      if (this.disposed || this.cancelled) return;
      // Only fail if DataChannel isn't already actively transferring/completed
      if (!this.dc || this.dc.readyState !== 'open') {
        this.callbacks.onPhaseChange(
          'failed',
          'Disconnected from signaling server before peer channel opened.',
        );
        this.cleanupPeerAndSocket();
      }
    });
  }

  private async initiateWebRTCConnection(): Promise<void> {
    if (!this.socket || !this.sessionCode || !this.authToken) return;

    try {
      const iceServers = await fetchIceServers();
      if (this.disposed || this.cancelled) return;

      const pc = new RTCPeerConnection({ iceServers });
      this.pc = pc;
      this.pendingRemoteIce = [];

      const dc = pc.createDataChannel('droplink-files', { ordered: true });
      dc.binaryType = 'arraybuffer';
      dc.bufferedAmountLowThreshold = BUFFERED_AMOUNT_LOW_THRESHOLD;
      this.dc = dc;

      this.bindDataChannelListeners(dc);

      pc.onicecandidate = (event) => {
        if (!event.candidate || !this.socket || !this.sessionCode || !this.authToken) return;
        this.socket.emit('signal:ice-candidate', {
          code: this.sessionCode,
          authToken: this.authToken,
          candidate: {
            candidate: event.candidate.candidate,
            sdpMid: event.candidate.sdpMid,
            sdpMLineIndex: event.candidate.sdpMLineIndex,
          },
        });
      };

      pc.onconnectionstatechange = () => {
        if (this.disposed || this.cancelled) return;
        if (pc.connectionState === 'failed') {
          this.handleFailure(
            'Peer-to-peer WebRTC connection failed. Strict NAT/firewall may require a TURN relay.',
          );
        } else if (pc.connectionState === 'disconnected') {
          this.handleFailure('Peer connection dropped unexpectedly.');
        }
      };

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      if (!offer.sdp) {
        throw new Error('Failed to generate local WebRTC SDP offer.');
      }

      const ack = await emitWithAck(this.socket, 'signal:offer', {
        code: this.sessionCode,
        authToken: this.authToken,
        sdp: { type: 'offer', sdp: offer.sdp },
      });

      if (!ack.ok) {
        throw new Error(ack.error?.message || 'Failed to relay WebRTC offer.');
      }
    } catch (err) {
      this.handleFailure(
        err instanceof Error ? err.message : 'Unable to establish WebRTC connection.',
      );
    }
  }

  private bindDataChannelListeners(channel: RTCDataChannel): void {
    channel.onopen = () => {
      if (this.disposed || this.cancelled) return;
      const totalBytes = this.stagedFiles.reduce((acc, f) => acc + f.size, 0);
      const manifest: DataChannelControlMessage = {
        type: 'manifest',
        totalBytes,
        files: this.stagedFiles.map((f, index) => ({
          index,
          name: f.name,
          size: f.size,
          mimeType: f.type || 'application/octet-stream',
        })),
      };
      channel.send(JSON.stringify(manifest));
      this.callbacks.onPhaseChange(
        'connected_waiting_accept',
        'Direct peer channel open. Waiting for receiver to click Accept & Download.',
      );
    };

    channel.onmessage = (event) => {
      if (typeof event.data !== 'string') return;
      try {
        const msg = JSON.parse(event.data) as DataChannelControlMessage;
        if (msg.type === 'accept') {
          void this.streamAllFiles(channel);
        } else if (msg.type === 'file-ack') {
          const resolver = this.ackResolvers.get(msg.index);
          if (resolver) {
            this.ackResolvers.delete(msg.index);
            resolver();
          }
        } else if (msg.type === 'cancel') {
          this.cancelled = true;
          this.rejectPendingAcks();
          this.cleanupPeerAndSocket();
          this.callbacks.onPhaseChange('cancelled', msg.reason || 'Receiver cancelled the transfer.');
        }
      } catch {
        // Ignore unrecognized control message
      }
    };

    channel.onerror = () => {
      if (!this.cancelled && !this.disposed) {
        this.handleFailure('WebRTC DataChannel encountered a transport error.');
      }
    };

    channel.onclose = () => {
      if (!this.cancelled && !this.disposed) {
        this.rejectPendingAcks();
      }
    };
  }

  private async streamAllFiles(channel: RTCDataChannel): Promise<void> {
    const totalBytes = this.stagedFiles.reduce((acc, f) => acc + f.size, 0);
    let sentSoFar = 0;
    let windowStartTime = performance.now();
    let windowBytes = 0;
    let currentSpeedBps = 0;

    this.callbacks.onPhaseChange('transferring', 'Streaming files directly over WebRTC DataChannel...');
    this.callbacks.onProgress({
      transferredBytes: 0,
      totalBytes,
      percentage: 0,
      bytesPerSecond: 0,
      currentFileIndex: 0,
      currentFileName: this.stagedFiles[0]?.name ?? '',
      totalFiles: this.stagedFiles.length,
    });

    try {
      for (let index = 0; index < this.stagedFiles.length; index += 1) {
        if (this.cancelled || this.disposed) return;

        const item = this.stagedFiles[index];
        const file = item.fileRef;
        if (!file) {
          throw new Error(`Missing local file handle for ${item.name}.`);
        }

        const startMsg: DataChannelControlMessage = {
          type: 'file-start',
          index,
          name: item.name,
          size: item.size,
          mimeType: item.type || 'application/octet-stream',
        };
        channel.send(JSON.stringify(startMsg));

        let offset = 0;
        while (offset < file.size) {
          if (this.cancelled || this.disposed) return;
          if (channel.readyState !== 'open') {
            throw new Error('Peer DataChannel closed before transfer completed.');
          }

          await waitForDataChannelDrain(channel, () => this.cancelled || this.disposed);

          const nextEnd = Math.min(offset + CHUNK_SIZE_BYTES, file.size);
          const chunkBuffer = await file.slice(offset, nextEnd).arrayBuffer();
          if (this.cancelled || this.disposed) return;

          channel.send(chunkBuffer);
          const chunkLen = chunkBuffer.byteLength;
          offset += chunkLen;
          sentSoFar += chunkLen;
          windowBytes += chunkLen;

          const now = performance.now();
          const elapsedMs = now - windowStartTime;
          if (elapsedMs >= SPEED_WINDOW_MS) {
            currentSpeedBps = (windowBytes / elapsedMs) * 1000;
            windowStartTime = now;
            windowBytes = 0;
          }

          // Report actual flushed bytes (read bytes minus queued SCTP buffer)
          const flushedBytes = Math.max(0, sentSoFar - channel.bufferedAmount);
          const pct =
            totalBytes > 0
              ? Math.min(99, Math.floor((flushedBytes / totalBytes) * 100))
              : 0;

          this.callbacks.onProgress({
            transferredBytes: flushedBytes,
            totalBytes,
            percentage: pct,
            bytesPerSecond: currentSpeedBps,
            currentFileIndex: index,
            currentFileName: item.name,
            totalFiles: this.stagedFiles.length,
          });
        }

        const endMsg: DataChannelControlMessage = { type: 'file-end', index };
        channel.send(JSON.stringify(endMsg));

        // Wait for receiver to verify byte count & assemble Blob before advancing
        await this.waitForFileAck(index);
      }

      if (this.cancelled || this.disposed) return;

      const completeMsg: DataChannelControlMessage = { type: 'transfer-complete' };
      channel.send(JSON.stringify(completeMsg));

      this.callbacks.onProgress({
        transferredBytes: totalBytes,
        totalBytes,
        percentage: 100,
        bytesPerSecond: currentSpeedBps,
        currentFileIndex: this.stagedFiles.length - 1,
        currentFileName: this.stagedFiles[this.stagedFiles.length - 1]?.name ?? '',
        totalFiles: this.stagedFiles.length,
      });

      this.callbacks.onPhaseChange(
        'completed',
        `Delivered ${this.stagedFiles.length} ${this.stagedFiles.length === 1 ? 'file' : 'files'} directly to receiver.`,
      );

      // Leave session & release signaling/peer resources cleanly after completion
      window.setTimeout(() => {
        if (!this.disposed) {
          this.disposeResourcesAfterCompletion();
        }
      }, 400);
    } catch (err) {
      if (!this.cancelled && !this.disposed) {
        this.handleFailure(
          err instanceof Error ? err.message : 'File streaming failed unexpectedly.',
        );
      }
    }
  }

  private waitForFileAck(index: number): Promise<void> {
    return new Promise((resolve, reject) => {
      if (this.cancelled || this.disposed) {
        reject(new Error('Transfer cancelled.'));
        return;
      }
      const timeout = window.setTimeout(() => {
        this.ackResolvers.delete(index);
        reject(new Error('Timed out waiting for receiver file confirmation.'));
      }, 30_000);

      this.ackResolvers.set(index, () => {
        window.clearTimeout(timeout);
        resolve();
      });
    });
  }

  private rejectPendingAcks(): void {
    this.ackResolvers.clear();
  }

  private async flushPendingIceCandidates(): Promise<void> {
    if (!this.pc || !this.pc.remoteDescription) return;
    const queued = [...this.pendingRemoteIce];
    this.pendingRemoteIce = [];
    for (const candidate of queued) {
      try {
        await this.pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // Ignore stale ICE candidate
      }
    }
  }

  private handleFailure(message: string): void {
    this.cancelled = true;
    this.rejectPendingAcks();
    this.cleanupPeerAndSocket();
    this.callbacks.onPhaseChange('failed', message);
  }

  private disposeResourcesAfterCompletion(): void {
    if (this.socket && this.sessionCode && this.authToken) {
      this.socket.emit('session:leave', {
        code: this.sessionCode,
        authToken: this.authToken,
      });
    }
    this.cleanupPeerAndSocket();
  }

  private cleanupPeerOnly(): void {
    this.pendingRemoteIce = [];
    if (this.dc) {
      this.dc.onopen = null;
      this.dc.onmessage = null;
      this.dc.onerror = null;
      this.dc.onclose = null;
      try {
        this.dc.close();
      } catch {
        // Ignore close errors
      }
      this.dc = null;
    }
    if (this.pc) {
      this.pc.onicecandidate = null;
      this.pc.onconnectionstatechange = null;
      this.pc.ondatachannel = null;
      try {
        this.pc.close();
      } catch {
        // Ignore close errors
      }
      this.pc = null;
    }
  }

  private cleanupPeerAndSocket(): void {
    this.cleanupPeerOnly();
    this.sessionCode = null;
    this.authToken = null;
    if (this.socket) {
      this.socket.removeAllListeners();
      this.socket.disconnect();
      this.socket = null;
    }
  }
}

export interface ReceiverCallbacks {
  onStateChange: (state: ReceiveConnectionState, message: string) => void;
  onManifest: (files: IncomingFileItem[]) => void;
  onProgress: (metrics: TransferProgressMetrics) => void;
  onFileSaved: (file: CompletedReceivedFile) => void;
}

export class ReceiverTransferController {
  private socket: Socket | null = null;
  private pc: RTCPeerConnection | null = null;
  private dc: RTCDataChannel | null = null;
  private sessionCode: string | null = null;
  private authToken: string | null = null;
  private pendingRemoteIce: RTCIceCandidateInit[] = [];
  private cancelled = false;
  private disposed = false;

  // Streaming reassembly state
  private totalManifestBytes = 0;
  private totalManifestFiles = 0;
  private totalReceivedBytes = 0;
  private activeFileIndex = -1;
  private activeFileName = '';
  private activeFileSize = 0;
  private activeFileMime = 'application/octet-stream';
  private activeFileReceivedBytes = 0;
  private activeFileChunks: ArrayBuffer[] = [];
  private windowStartTime = 0;
  private windowBytes = 0;
  private currentSpeedBps = 0;

  private readonly callbacks: ReceiverCallbacks;

  constructor(callbacks: ReceiverCallbacks) {
    this.callbacks = callbacks;
  }

  public async connectWithCode(formattedOrRawCode: string): Promise<void> {
    this.cleanupAllResources();
    this.cancelled = false;
    this.disposed = false;

    const cleanCode = formattedOrRawCode.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (cleanCode.length !== 8) {
      this.callbacks.onStateChange(
        'invalid_code',
        'Transfer code must be exactly 8 uppercase alphanumeric characters.',
      );
      return;
    }

    this.callbacks.onStateChange('connecting', 'Connecting to signaling server...');

    try {
      const socket = createSignalingSocket();
      this.socket = socket;
      this.bindSocketListeners(socket);

      await isSocketConnectedPromise(socket);
      if (this.disposed) return;

      const joinRes = await emitWithAck<{
        code: string;
        authToken: string;
        files: Array<{ name: string; size: number; type: string }>;
      }>(socket, 'session:join', { code: cleanCode });

      if (!joinRes.ok || !joinRes.data) {
        const errCode = joinRes.error?.code;
        if (errCode === 'INVALID_CODE' || errCode === 'NOT_FOUND_OR_EXPIRED') {
          throw new Error(joinRes.error?.message || 'Transfer code is invalid or has expired.');
        }
        throw new Error(joinRes.error?.message || 'Unable to join transfer session.');
      }

      this.sessionCode = joinRes.data.code;
      this.authToken = joinRes.data.authToken;

      if (Array.isArray(joinRes.data.files) && joinRes.data.files.length > 0) {
        this.callbacks.onManifest(
          joinRes.data.files.map((f, index) => ({
            id: `incoming-${index}-${f.name}`,
            index,
            name: f.name,
            extension: getFileExtension(f.name),
            size: f.size,
            type: f.type,
          })),
        );
      }

      this.callbacks.onStateChange(
        'awaiting_approval',
        'Connected to signaling session. Waiting for the sender to approve your connection.',
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to join transfer session.';
      this.cleanupAllResources();
      this.callbacks.onStateChange('connection_failed', msg);
    }
  }

  public acceptAndDownload(): void {
    if (!this.dc || this.dc.readyState !== 'open') {
      this.callbacks.onStateChange(
        'connection_failed',
        'WebRTC DataChannel is not open. Please retry connecting.',
      );
      return;
    }

    this.totalReceivedBytes = 0;
    this.windowStartTime = performance.now();
    this.windowBytes = 0;
    this.currentSpeedBps = 0;

    this.callbacks.onStateChange('transferring', 'Receiving files directly from sender...');
    const msg: DataChannelControlMessage = { type: 'accept' };
    this.dc.send(JSON.stringify(msg));
  }

  public cancelTransfer(reason = 'Receiver cancelled the transfer.'): void {
    this.cancelled = true;

    if (this.dc && this.dc.readyState === 'open') {
      try {
        const msg: DataChannelControlMessage = { type: 'cancel', reason };
        this.dc.send(JSON.stringify(msg));
      } catch {
        // Ignore send errors during teardown
      }
    }

    if (this.socket && this.sessionCode && this.authToken) {
      this.socket.emit('session:leave', {
        code: this.sessionCode,
        authToken: this.authToken,
      });
    }

    this.cleanupAllResources();
    this.callbacks.onStateChange('cancelled', reason);
  }

  public reset(): void {
    this.cancelled = true;
    if (this.socket && this.sessionCode && this.authToken) {
      this.socket.emit('session:leave', {
        code: this.sessionCode,
        authToken: this.authToken,
      });
    }
    this.cleanupAllResources();
    this.callbacks.onManifest([]);
    this.callbacks.onStateChange(
      'idle',
      'Waiting for an 8-character uppercase alphanumeric transfer code.',
    );
  }

  public dispose(): void {
    this.disposed = true;
    this.cancelled = true;
    if (this.socket && this.sessionCode && this.authToken) {
      this.socket.emit('session:leave', {
        code: this.sessionCode,
        authToken: this.authToken,
      });
    }
    this.cleanupAllResources();
  }

  private bindSocketListeners(socket: Socket): void {
    socket.on('session:approved', async () => {
      if (this.disposed || this.cancelled) return;
      this.callbacks.onStateChange('connecting', 'Sender approved. Negotiating WebRTC peer connection...');
      await this.preparePeerConnection();
    });

    socket.on('session:rejected', (notice: { reason?: string }) => {
      if (this.disposed) return;
      this.cleanupAllResources();
      this.callbacks.onStateChange(
        'connection_failed',
        notice?.reason || 'The sender declined the connection request.',
      );
    });

    socket.on(
      'signal:offer',
      async (payload: { code: string; sdp: RTCSessionDescriptionInit }) => {
        if (this.disposed || this.cancelled || payload.code !== this.sessionCode) return;
        try {
          if (!this.pc) {
            await this.preparePeerConnection();
          }
          if (!this.pc || !this.socket || !this.authToken) return;

          await this.pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
          await this.flushPendingIceCandidates();

          const answer = await this.pc.createAnswer();
          await this.pc.setLocalDescription(answer);
          if (!answer.sdp) {
            throw new Error('Failed to create WebRTC SDP answer.');
          }

          const ack = await emitWithAck(this.socket, 'signal:answer', {
            code: this.sessionCode,
            authToken: this.authToken,
            sdp: { type: 'answer', sdp: answer.sdp },
          });

          if (!ack.ok) {
            throw new Error(ack.error?.message || 'Failed to send WebRTC answer.');
          }
        } catch (err) {
          this.handleFailure(
            err instanceof Error ? err.message : 'Failed during WebRTC offer/answer handshake.',
          );
        }
      },
    );

    socket.on(
      'signal:ice-candidate',
      async (payload: { code: string; candidate: RTCIceCandidateInit }) => {
        if (this.disposed || !this.pc || payload.code !== this.sessionCode) return;
        try {
          if (this.pc.remoteDescription) {
            await this.pc.addIceCandidate(new RTCIceCandidate(payload.candidate));
          } else {
            this.pendingRemoteIce.push(payload.candidate);
          }
        } catch {
          // Ignore late ICE candidates safely
        }
      },
    );

    socket.on('session:peer-disconnected', (notice: { reason?: string }) => {
      if (this.disposed || this.cancelled) return;
      this.handleFailure(notice?.reason || 'Sender disconnected.');
    });

    socket.on('session:expired', (notice: { reason?: string }) => {
      if (this.disposed) return;
      this.handleFailure(notice?.reason || 'Transfer session expired.');
    });
  }

  private async preparePeerConnection(): Promise<void> {
    if (this.pc) return;
    const iceServers = await fetchIceServers();
    if (this.disposed || this.cancelled) return;

    const pc = new RTCPeerConnection({ iceServers });
    this.pc = pc;
    this.pendingRemoteIce = [];

    pc.onicecandidate = (event) => {
      if (!event.candidate || !this.socket || !this.sessionCode || !this.authToken) return;
      this.socket.emit('signal:ice-candidate', {
        code: this.sessionCode,
        authToken: this.authToken,
        candidate: {
          candidate: event.candidate.candidate,
          sdpMid: event.candidate.sdpMid,
          sdpMLineIndex: event.candidate.sdpMLineIndex,
        },
      });
    };

    pc.onconnectionstatechange = () => {
      if (this.disposed || this.cancelled) return;
      if (pc.connectionState === 'failed') {
        this.handleFailure(
          'Peer-to-peer WebRTC connection failed. Network NAT/firewall may require a TURN server.',
        );
      } else if (pc.connectionState === 'disconnected') {
        this.handleFailure('Peer connection disconnected unexpectedly.');
      }
    };

    pc.ondatachannel = (event) => {
      const channel = event.channel;
      channel.binaryType = 'arraybuffer';
      this.dc = channel;
      this.bindDataChannelListeners(channel);
    };
  }

  private bindDataChannelListeners(channel: RTCDataChannel): void {
    channel.onmessage = (event) => {
      if (this.disposed || this.cancelled) return;

      if (typeof event.data === 'string') {
        this.handleControlMessage(channel, event.data);
        return;
      }

      if (event.data instanceof ArrayBuffer) {
        this.handleBinaryChunk(event.data);
        return;
      }

      if (event.data instanceof Blob) {
        void event.data.arrayBuffer().then((buf) => {
          if (!this.disposed && !this.cancelled) {
            this.handleBinaryChunk(buf);
          }
        });
      }
    };

    channel.onerror = () => {
      if (!this.cancelled && !this.disposed) {
        this.handleFailure('DataChannel transport error.');
      }
    };
  }

  private handleControlMessage(channel: RTCDataChannel, raw: string): void {
    let msg: DataChannelControlMessage;
    try {
      msg = JSON.parse(raw) as DataChannelControlMessage;
    } catch {
      return;
    }

    if (msg.type === 'manifest') {
      this.totalManifestBytes = msg.totalBytes;
      this.totalManifestFiles = msg.files.length;
      this.callbacks.onManifest(
        msg.files.map((f) => ({
          id: `incoming-${f.index}-${f.name}`,
          index: f.index,
          name: f.name,
          extension: getFileExtension(f.name),
          size: f.size,
          type: f.mimeType,
        })),
      );
      this.callbacks.onStateChange(
        'connected',
        'Direct WebRTC peer channel connected. Review incoming files and click Accept & Download.',
      );
      return;
    }

    if (msg.type === 'file-start') {
      this.activeFileChunks = [];
      this.activeFileIndex = msg.index;
      this.activeFileName = msg.name;
      this.activeFileSize = msg.size;
      this.activeFileMime = msg.mimeType || 'application/octet-stream';
      this.activeFileReceivedBytes = 0;
      return;
    }

    if (msg.type === 'file-end') {
      if (this.activeFileReceivedBytes !== this.activeFileSize) {
        this.activeFileChunks = [];
        this.handleFailure(
          `Integrity check failed for ${this.activeFileName}: received ${this.activeFileReceivedBytes} of ${this.activeFileSize} bytes.`,
        );
        return;
      }

      const assembledBlob = new Blob(this.activeFileChunks, {
        type: this.activeFileMime,
      });
      // Immediately release chunk ArrayBuffer references
      this.activeFileChunks = [];

      triggerBrowserBlobDownload(assembledBlob, this.activeFileName);

      this.callbacks.onFileSaved({
        id: `saved-${msg.index}-${Date.now()}`,
        name: this.activeFileName,
        size: this.activeFileSize,
        type: this.activeFileMime,
        completedAt: Date.now(),
      });

      const ack: DataChannelControlMessage = { type: 'file-ack', index: msg.index };
      channel.send(JSON.stringify(ack));
      return;
    }

    if (msg.type === 'transfer-complete') {
      this.callbacks.onProgress({
        transferredBytes: this.totalManifestBytes,
        totalBytes: this.totalManifestBytes,
        percentage: 100,
        bytesPerSecond: this.currentSpeedBps,
        currentFileIndex: Math.max(0, this.totalManifestFiles - 1),
        currentFileName: this.activeFileName,
        totalFiles: this.totalManifestFiles,
      });
      this.callbacks.onStateChange(
        'completed',
        `Received and saved ${this.totalManifestFiles} ${this.totalManifestFiles === 1 ? 'file' : 'files'} directly from peer.`,
      );
      window.setTimeout(() => {
        if (!this.disposed) {
          this.disposeResourcesAfterCompletion();
        }
      }, 400);
      return;
    }

    if (msg.type === 'cancel') {
      this.cancelled = true;
      this.cleanupAllResources();
      this.callbacks.onStateChange('cancelled', msg.reason || 'Sender cancelled the transfer.');
    }
  }

  private handleBinaryChunk(buffer: ArrayBuffer): void {
    this.activeFileChunks.push(buffer);
    const len = buffer.byteLength;
    this.activeFileReceivedBytes += len;
    this.totalReceivedBytes += len;
    this.windowBytes += len;

    const now = performance.now();
    const elapsedMs = now - this.windowStartTime;
    if (elapsedMs >= SPEED_WINDOW_MS) {
      this.currentSpeedBps = (this.windowBytes / elapsedMs) * 1000;
      this.windowStartTime = now;
      this.windowBytes = 0;
    }

    const pct =
      this.totalManifestBytes > 0
        ? Math.min(99, Math.floor((this.totalReceivedBytes / this.totalManifestBytes) * 100))
        : 0;

    this.callbacks.onProgress({
      transferredBytes: this.totalReceivedBytes,
      totalBytes: this.totalManifestBytes,
      percentage: pct,
      bytesPerSecond: this.currentSpeedBps,
      currentFileIndex: Math.max(0, this.activeFileIndex),
      currentFileName: this.activeFileName,
      totalFiles: this.totalManifestFiles,
    });
  }

  private async flushPendingIceCandidates(): Promise<void> {
    if (!this.pc || !this.pc.remoteDescription) return;
    const queued = [...this.pendingRemoteIce];
    this.pendingRemoteIce = [];
    for (const candidate of queued) {
      try {
        await this.pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // Ignore stale ICE candidates
      }
    }
  }

  private handleFailure(message: string): void {
    this.cancelled = true;
    this.cleanupAllResources();
    this.callbacks.onStateChange('connection_failed', message);
  }

  private disposeResourcesAfterCompletion(): void {
    if (this.socket && this.sessionCode && this.authToken) {
      this.socket.emit('session:leave', {
        code: this.sessionCode,
        authToken: this.authToken,
      });
    }
    this.cleanupAllResources();
  }

  private cleanupAllResources(): void {
    this.activeFileChunks = [];
    this.pendingRemoteIce = [];
    this.activeFileReceivedBytes = 0;
    this.activeFileSize = 0;

    if (this.dc) {
      this.dc.onopen = null;
      this.dc.onmessage = null;
      this.dc.onerror = null;
      this.dc.onclose = null;
      try {
        this.dc.close();
      } catch {
        // Ignore close errors
      }
      this.dc = null;
    }

    if (this.pc) {
      this.pc.onicecandidate = null;
      this.pc.onconnectionstatechange = null;
      this.pc.ondatachannel = null;
      try {
        this.pc.close();
      } catch {
        // Ignore close errors
      }
      this.pc = null;
    }

    this.sessionCode = null;
    this.authToken = null;
    if (this.socket) {
      this.socket.removeAllListeners();
      this.socket.disconnect();
      this.socket = null;
    }
  }
}
