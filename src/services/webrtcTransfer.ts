import type { Socket } from 'socket.io-client';
import type {
  CompletedReceivedFile,
  FileTransferProgress,
  IncomingFileItem,
  PeerChannelState,
  PeerDeviceInfo,
  PeerStatusSnapshot,
  ReceiveConnectionState,
  SendTransferPhase,
  SignalingLinkState,
  StagedFile,
  TransferProgressMetrics,
} from '../types/transfer';
import { getLocalDeviceInfo } from '../utils/deviceInfo';
import { getFileExtension } from '../utils/formatters';
import {
  createSignalingSocket,
  diagnoseSignalingError,
  emitWithAck,
  fetchIceServers,
  resolveSignalingBaseUrl,
} from './signalingClient';

const CHUNK_SIZE_BYTES = 64 * 1024; // 64 KB safe across WebRTC SCTP implementations
const BUFFERED_AMOUNT_LOW_THRESHOLD = 256 * 1024; // 256 KB
const MAX_BUFFERED_AMOUNT = 1024 * 1024; // 1 MB high-water mark
const SPEED_WINDOW_MS = 450;
const PROGRESS_EMIT_INTERVAL_MS = 85;
const TRANSIENT_DISCONNECT_GRACE_MS = 3500;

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

function isSocketConnectedPromise(
  socket: Socket,
  baseUrl: string,
  timeoutMs = 25000,
): Promise<void> {
  if (socket.connected) {
    socket.io.reconnection(false);
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    let settled = false;
    let lastError: Error = new Error('Unable to reach the signaling server.');

    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      void diagnoseSignalingError(baseUrl, lastError).then((msg) => {
        reject(new Error(msg));
      });
    }, timeoutMs);

    const onConnect = () => {
      if (settled) return;
      settled = true;
      cleanup();
      // Session state on the server is bound to the active socket ID, so disable
      // post-connect auto-reconnect once paired and handle drops explicitly.
      socket.io.reconnection(false);
      resolve();
    };

    const failWithError = (err: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      void diagnoseSignalingError(baseUrl, err).then((msg) => {
        reject(new Error(msg));
      });
    };

    const onError = (err: Error) => {
      lastError = err;
      const lower = (err.message || '').toLowerCase();
      // Fail immediately on explicit server rejection or when reconnection is disabled
      if (!socket.active || lower.includes('cors') || lower.includes('too many')) {
        failWithError(err);
      }
    };

    const onReconnectFailed = () => {
      failWithError(lastError);
    };

    const cleanup = () => {
      window.clearTimeout(timer);
      socket.off('connect', onConnect);
      socket.off('connect_error', onError);
      socket.io.off('reconnect_failed', onReconnectFailed);
    };

    socket.on('connect', onConnect);
    socket.on('connect_error', onError);
    socket.io.on('reconnect_failed', onReconnectFailed);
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

function triggerBrowserBlobDownload(objectUrl: string, fileName: string): void {
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = fileName;
  anchor.rel = 'noopener';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}

function computeEtaSeconds(remainingBytes: number, speedBps: number): number | null {
  if (remainingBytes <= 0) return 0;
  if (!Number.isFinite(speedBps) || speedBps <= 100) return null;
  return remainingBytes / speedBps;
}

export interface SenderCallbacks {
  onPhaseChange: (phase: SendTransferPhase, message: string) => void;
  onSessionCode: (code: string, expiresAt: number) => void;
  onSessionExpirationUpdated?: (expiresAt: number) => void;
  onProgress: (metrics: TransferProgressMetrics) => void;
  onDiagnosticsChange?: (snapshot: PeerStatusSnapshot) => void;
}

export class SenderTransferController {
  private socket: Socket | null = null;
  private resolvedSignalingUrl: string | undefined = undefined;
  private pc: RTCPeerConnection | null = null;
  private dc: RTCDataChannel | null = null;
  private sessionCode: string | null = null;
  private authToken: string | null = null;
  private stagedFiles: StagedFile[] = [];
  private pendingRemoteIce: RTCIceCandidateInit[] = [];
  private cancelled = false;
  private disposed = false;
  private ackResolvers = new Map<
    number,
    { resolve: () => void; reject: (err: Error) => void; timer: number }
  >();
  private expirationTimer: number | null = null;
  private disconnectGraceTimer: number | null = null;

  private readonly localDevice: PeerDeviceInfo = getLocalDeviceInfo();
  private receiverDevice: PeerDeviceInfo | null = null;
  private signalingState: SignalingLinkState = 'disconnected';
  private peerChannelState: PeerChannelState = 'idle';
  private networkOnline: boolean =
    typeof navigator !== 'undefined' ? navigator.onLine : true;

  private readonly callbacks: SenderCallbacks;

  private readonly handleOnline = () => {
    this.networkOnline = true;
    this.emitDiagnostics();
  };

  private readonly handleOffline = () => {
    this.networkOnline = false;
    this.emitDiagnostics();
  };

  constructor(callbacks: SenderCallbacks) {
    this.callbacks = callbacks;
    if (typeof window !== 'undefined') {
      window.addEventListener('online', this.handleOnline);
      window.addEventListener('offline', this.handleOffline);
    }
    this.emitDiagnostics();
  }

  private emitDiagnostics(): void {
    this.callbacks.onDiagnosticsChange?.({
      senderDevice: this.localDevice,
      receiverDevice: this.receiverDevice,
      signalingState: this.signalingState,
      peerChannelState: this.peerChannelState,
      networkOnline: this.networkOnline,
    });
  }

  private scheduleExpirationTimer(expiresAt: number): void {
    this.clearExpirationTimer();
    const delayMs = Math.max(0, expiresAt - Date.now());
    this.expirationTimer = window.setTimeout(() => {
      if (this.disposed || this.cancelled) return;
      if (this.peerChannelState === 'streaming') return;
      this.handleExpiration('Transfer session expired due to inactivity.');
    }, delayMs + 250);
  }

  private clearExpirationTimer(): void {
    if (this.expirationTimer !== null) {
      window.clearTimeout(this.expirationTimer);
      this.expirationTimer = null;
    }
  }

  private clearDisconnectGraceTimer(): void {
    if (this.disconnectGraceTimer !== null) {
      window.clearTimeout(this.disconnectGraceTimer);
      this.disconnectGraceTimer = null;
    }
  }

  public async startSession(files: StagedFile[]): Promise<void> {
    this.cleanupPeerAndSocket();
    this.cancelled = false;
    this.disposed = false;
    this.receiverDevice = null;
    this.peerChannelState = 'idle';
    this.signalingState = 'connecting';
    this.emitDiagnostics();

    this.stagedFiles = files.filter((f) => Boolean(f.fileRef));
    if (this.stagedFiles.length === 0) {
      this.signalingState = 'error';
      this.emitDiagnostics();
      this.callbacks.onPhaseChange('failed', 'No readable local file handles found.');
      return;
    }

    if (!this.networkOnline) {
      this.signalingState = 'error';
      this.emitDiagnostics();
      this.callbacks.onPhaseChange(
        'failed',
        'Your device appears to be offline. Reconnect to the internet and try again.',
      );
      return;
    }

    this.callbacks.onPhaseChange('creating_session', 'Connecting to signaling server...');

    try {
      const signalingUrl = await resolveSignalingBaseUrl();
      if (this.disposed) return;
      this.resolvedSignalingUrl = signalingUrl;

      const socket = createSignalingSocket(signalingUrl);
      this.socket = socket;
      this.bindSocketListeners(socket);

      await isSocketConnectedPromise(socket, signalingUrl);
      if (this.disposed) return;

      this.signalingState = 'connected';
      this.emitDiagnostics();

      const metadata = this.stagedFiles.map((f) => ({
        name: f.name,
        size: f.size,
        type: f.type || 'application/octet-stream',
      }));

      const res = await emitWithAck<{
        code: string;
        authToken: string;
        expiresAt: number;
      }>(socket, 'session:create', {
        files: metadata,
        device: this.localDevice,
      });

      if (!res.ok || !res.data) {
        throw new Error(res.error?.message || 'Could not create transfer session.');
      }

      this.sessionCode = res.data.code;
      this.authToken = res.data.authToken;
      this.scheduleExpirationTimer(res.data.expiresAt);
      this.callbacks.onSessionCode(res.data.code, res.data.expiresAt);
      this.callbacks.onPhaseChange(
        'waiting_for_receiver',
        'Share this code or QR link. Waiting for a receiver to request pairing.',
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to start transfer session.';
      this.signalingState = 'error';
      this.cleanupPeerAndSocket();
      this.emitDiagnostics();
      this.callbacks.onPhaseChange('failed', msg);
    }
  }

  public async approveReceiver(): Promise<void> {
    if (!this.socket || !this.sessionCode || !this.authToken) return;

    this.peerChannelState = 'negotiating';
    this.emitDiagnostics();
    this.callbacks.onPhaseChange('connecting', 'Authorizing receiver and initializing WebRTC...');

    const res = await emitWithAck<{ code: string; approvedAt: number; expiresAt?: number }>(
      this.socket,
      'session:approve',
      {
        code: this.sessionCode,
        authToken: this.authToken,
      },
    );

    if (!res.ok) {
      this.peerChannelState = 'failed';
      this.emitDiagnostics();
      this.callbacks.onPhaseChange(
        'failed',
        res.error?.message || 'Unable to authorize receiver.',
      );
      return;
    }

    if (res.data?.expiresAt) {
      this.scheduleExpirationTimer(res.data.expiresAt);
      this.callbacks.onSessionExpirationUpdated?.(res.data.expiresAt);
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
      this.receiverDevice = null;
      this.peerChannelState = 'idle';
      this.emitDiagnostics();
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
    this.signalingState = 'disconnected';
    this.peerChannelState = 'closed';
    this.receiverDevice = null;
    this.emitDiagnostics();
    this.callbacks.onPhaseChange('cancelled', reason);
  }

  public dispose(): void {
    this.disposed = true;
    this.cancelled = true;
    this.rejectPendingAcks();
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', this.handleOnline);
      window.removeEventListener('offline', this.handleOffline);
    }
    if (this.socket && this.sessionCode && this.authToken) {
      this.socket.emit('session:leave', {
        code: this.sessionCode,
        authToken: this.authToken,
      });
    }
    this.cleanupPeerAndSocket();
  }

  private bindSocketListeners(socket: Socket): void {
    socket.on(
      'session:receiver-requested',
      (notice?: { receiverDevice?: PeerDeviceInfo | null }) => {
        if (this.disposed) return;
        this.receiverDevice = notice?.receiverDevice ?? {
          label: 'Remote Peer Device',
          category: 'unknown',
        };
        this.peerChannelState = 'idle';
        this.emitDiagnostics();
        this.callbacks.onPhaseChange(
          'pending_approval',
          'A receiver entered your transfer code. Approve to establish the direct WebRTC channel.',
        );
      },
    );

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
          // Ignore stale ICE candidates safely
        }
      },
    );

    socket.on('session:peer-disconnected', (notice: { reason?: string }) => {
      if (this.disposed) return;
      const wasStreaming = this.peerChannelState === 'streaming';
      this.receiverDevice = null;
      this.rejectPendingAcks();
      this.cleanupPeerOnly();

      if (wasStreaming) {
        this.cancelled = true;
        this.peerChannelState = 'failed';
        this.emitDiagnostics();
        this.callbacks.onPhaseChange(
          'failed',
          notice?.reason || 'Receiver disconnected before the transfer finished.',
        );
        return;
      }

      this.cancelled = false;
      this.peerChannelState = 'idle';
      this.emitDiagnostics();
      this.callbacks.onPhaseChange(
        'waiting_for_receiver',
        notice?.reason ||
          'Receiver disconnected. Your session code remains active so they can reconnect.',
      );
    });

    socket.on('session:expired', (notice: { reason?: string }) => {
      if (this.disposed) return;
      this.handleExpiration(notice?.reason || 'Transfer session expired due to inactivity.');
    });

    socket.on('disconnect', () => {
      if (this.disposed || this.cancelled) return;
      this.signalingState = 'disconnected';
      this.emitDiagnostics();
      if (!this.dc || this.dc.readyState !== 'open') {
        this.cleanupPeerAndSocket();
        this.callbacks.onPhaseChange(
          'failed',
          'Disconnected from signaling server before peer channel opened.',
        );
      }
    });
  }

  private async initiateWebRTCConnection(): Promise<void> {
    if (!this.socket || !this.sessionCode || !this.authToken) return;

    try {
      const iceServers = await fetchIceServers(this.resolvedSignalingUrl);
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

      const handleConnState = (state: string) => {
        if (this.disposed || this.cancelled) return;
        if (state === 'connected' || state === 'completed') {
          this.clearDisconnectGraceTimer();
        } else if (state === 'failed') {
          this.clearDisconnectGraceTimer();
          this.handleFailure(
            'Peer-to-peer WebRTC connection failed. Strict NAT/firewall may require a TURN relay.',
          );
        } else if (state === 'disconnected') {
          this.clearDisconnectGraceTimer();
          this.disconnectGraceTimer = window.setTimeout(() => {
            if (this.disposed || this.cancelled) return;
            if (pc.connectionState === 'disconnected' || pc.iceConnectionState === 'disconnected') {
              this.handleFailure('Peer connection dropped unexpectedly.');
            }
          }, TRANSIENT_DISCONNECT_GRACE_MS);
        }
      };

      pc.onconnectionstatechange = () => handleConnState(pc.connectionState);
      pc.oniceconnectionstatechange = () => handleConnState(pc.iceConnectionState);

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
      this.peerChannelState = 'connected';
      this.emitDiagnostics();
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
            resolver.resolve();
          }
        } else if (msg.type === 'cancel') {
          this.cancelled = true;
          this.rejectPendingAcks();
          this.cleanupPeerAndSocket();
          this.signalingState = 'disconnected';
          this.peerChannelState = 'closed';
          this.receiverDevice = null;
          this.emitDiagnostics();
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
        this.rejectPendingAcks('Peer DataChannel closed unexpectedly.');
        if (this.peerChannelState === 'streaming') {
          this.handleFailure('Peer DataChannel closed unexpectedly before transfer completed.');
        }
      }
    };
  }

  private async streamAllFiles(channel: RTCDataChannel): Promise<void> {
    this.clearExpirationTimer();
    this.peerChannelState = 'streaming';
    this.emitDiagnostics();

    const totalBytes = this.stagedFiles.reduce((acc, f) => acc + f.size, 0);
    const fileStates: FileTransferProgress[] = this.stagedFiles.map((file, idx) => ({
      index: idx,
      name: file.name,
      size: file.size,
      transferredBytes: 0,
      percentage: 0,
      status: 'queued',
    }));

    const transferStartTime = performance.now();
    let sentSoFar = 0;
    let completedBytesBeforeCurrent = 0;
    let completedFilesCount = 0;
    let windowStartTime = transferStartTime;
    let windowBytes = 0;
    let smoothedSpeedBps = 0;
    let lastEmitTime = 0;

    const emitMetrics = (currentIndex: number, force = false) => {
      const now = performance.now();
      if (!force && now - lastEmitTime < PROGRESS_EMIT_INTERVAL_MS) return;
      lastEmitTime = now;

      const flushedBytes = Math.min(totalBytes, Math.max(0, sentSoFar - channel.bufferedAmount));
      const pct =
        totalBytes > 0 ? Math.min(99, Math.floor((flushedBytes / totalBytes) * 100)) : 0;
      const elapsedMs = Math.max(1, now - transferStartTime);
      const averageBps = (flushedBytes / elapsedMs) * 1000;
      const effectiveSpeed = smoothedSpeedBps > 0 ? smoothedSpeedBps : averageBps;
      const etaSeconds = computeEtaSeconds(totalBytes - flushedBytes, effectiveSpeed);

      this.callbacks.onProgress({
        transferredBytes: flushedBytes,
        totalBytes,
        percentage: pct,
        bytesPerSecond: smoothedSpeedBps,
        averageBytesPerSecond: averageBps,
        estimatedRemainingSeconds: etaSeconds,
        elapsedMs,
        currentFileIndex: currentIndex,
        currentFileName: this.stagedFiles[currentIndex]?.name ?? '',
        totalFiles: this.stagedFiles.length,
        completedFilesCount,
        fileProgress: fileStates.map((item) => ({ ...item })),
      });
    };

    this.callbacks.onPhaseChange('transferring', 'Streaming files directly over WebRTC DataChannel...');
    emitMetrics(0, true);

    try {
      for (let index = 0; index < this.stagedFiles.length; index += 1) {
        if (this.cancelled || this.disposed) return;

        const item = this.stagedFiles[index];
        const file = item.fileRef;
        if (!file) {
          throw new Error(`Missing local file handle for ${item.name}.`);
        }

        fileStates[index].status = 'transferring';
        emitMetrics(index, true);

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
          const elapsedWindow = now - windowStartTime;
          if (elapsedWindow >= SPEED_WINDOW_MS) {
            const instantBps = (windowBytes / elapsedWindow) * 1000;
            smoothedSpeedBps =
              smoothedSpeedBps > 0
                ? smoothedSpeedBps * 0.6 + instantBps * 0.4
                : instantBps;
            windowStartTime = now;
            windowBytes = 0;
          }

          const totalFlushed = Math.max(0, sentSoFar - channel.bufferedAmount);
          const currentFileFlushed = Math.max(
            0,
            Math.min(item.size, totalFlushed - completedBytesBeforeCurrent),
          );
          fileStates[index].transferredBytes = currentFileFlushed;
          fileStates[index].percentage =
            item.size > 0
              ? Math.min(99, Math.floor((currentFileFlushed / item.size) * 100))
              : 100;

          emitMetrics(index);
        }

        const endMsg: DataChannelControlMessage = { type: 'file-end', index };
        channel.send(JSON.stringify(endMsg));

        await this.waitForFileAck(index);

        completedBytesBeforeCurrent += item.size;
        completedFilesCount += 1;
        fileStates[index].transferredBytes = item.size;
        fileStates[index].percentage = 100;
        fileStates[index].status = 'completed';
        emitMetrics(index, true);
      }

      if (this.cancelled || this.disposed) return;

      const completeMsg: DataChannelControlMessage = { type: 'transfer-complete' };
      channel.send(JSON.stringify(completeMsg));

      const totalElapsedMs = Math.max(1, performance.now() - transferStartTime);
      const averageBps = (totalBytes / totalElapsedMs) * 1000;

      this.peerChannelState = 'closed';
      this.emitDiagnostics();

      this.callbacks.onProgress({
        transferredBytes: totalBytes,
        totalBytes,
        percentage: 100,
        bytesPerSecond: smoothedSpeedBps > 0 ? smoothedSpeedBps : averageBps,
        averageBytesPerSecond: averageBps,
        estimatedRemainingSeconds: 0,
        elapsedMs: totalElapsedMs,
        currentFileIndex: this.stagedFiles.length - 1,
        currentFileName: this.stagedFiles[this.stagedFiles.length - 1]?.name ?? '',
        totalFiles: this.stagedFiles.length,
        completedFilesCount: this.stagedFiles.length,
        fileProgress: fileStates.map((item) => ({
          ...item,
          transferredBytes: item.size,
          percentage: 100,
          status: 'completed',
        })),
      });

      this.callbacks.onPhaseChange(
        'completed',
        `Delivered ${this.stagedFiles.length} ${this.stagedFiles.length === 1 ? 'file' : 'files'} directly to receiver.`,
      );

      window.setTimeout(() => {
        if (!this.disposed) {
          this.disposeResourcesAfterCompletion();
        }
      }, 1500);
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
      const timer = window.setTimeout(() => {
        this.ackResolvers.delete(index);
        reject(new Error('Timed out waiting for receiver file confirmation.'));
      }, 30_000);

      this.ackResolvers.set(index, {
        timer,
        resolve: () => {
          window.clearTimeout(timer);
          resolve();
        },
        reject: (err: Error) => {
          window.clearTimeout(timer);
          reject(err);
        },
      });
    });
  }

  private rejectPendingAcks(reason = 'Transfer cancelled.'): void {
    for (const entry of this.ackResolvers.values()) {
      window.clearTimeout(entry.timer);
      entry.reject(new Error(reason));
    }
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

  private handleExpiration(message: string): void {
    this.cancelled = true;
    this.rejectPendingAcks();
    this.cleanupPeerAndSocket();
    this.signalingState = 'expired';
    this.peerChannelState = 'closed';
    this.receiverDevice = null;
    this.emitDiagnostics();
    this.callbacks.onPhaseChange('expired', message);
  }

  private handleFailure(message: string): void {
    this.cancelled = true;
    this.rejectPendingAcks();
    this.cleanupPeerAndSocket();
    this.peerChannelState = 'failed';
    this.signalingState = 'error';
    this.emitDiagnostics();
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
    this.signalingState = 'disconnected';
    this.peerChannelState = 'closed';
    this.emitDiagnostics();
  }

  private cleanupPeerOnly(): void {
    this.clearDisconnectGraceTimer();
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
      this.pc.oniceconnectionstatechange = null;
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
    this.clearExpirationTimer();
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
  onSessionMeta?: (expiresAt: number) => void;
  onProgress: (metrics: TransferProgressMetrics) => void;
  onFileSaved: (file: CompletedReceivedFile) => void;
  onDiagnosticsChange?: (snapshot: PeerStatusSnapshot) => void;
}

export class ReceiverTransferController {
  private socket: Socket | null = null;
  private resolvedSignalingUrl: string | undefined = undefined;
  private pc: RTCPeerConnection | null = null;
  private dc: RTCDataChannel | null = null;
  private sessionCode: string | null = null;
  private authToken: string | null = null;
  private pendingRemoteIce: RTCIceCandidateInit[] = [];
  private cancelled = false;
  private disposed = false;
  private expirationTimer: number | null = null;
  private disconnectGraceTimer: number | null = null;

  // Streaming reassembly state
  private totalManifestBytes = 0;
  private totalManifestFiles = 0;
  private totalReceivedBytes = 0;
  private transferStartTime = 0;
  private activeFileIndex = -1;
  private activeFileName = '';
  private activeFileSize = 0;
  private activeFileMime = 'application/octet-stream';
  private activeFileReceivedBytes = 0;
  private activeFileChunks: ArrayBuffer[] = [];
  private fileProgressStates: FileTransferProgress[] = [];
  private completedFilesCount = 0;
  private windowStartTime = 0;
  private windowBytes = 0;
  private smoothedSpeedBps = 0;
  private lastEmitTime = 0;
  private savedObjectUrls: string[] = [];

  private readonly localDevice: PeerDeviceInfo = getLocalDeviceInfo();
  private senderDevice: PeerDeviceInfo | null = null;
  private signalingState: SignalingLinkState = 'disconnected';
  private peerChannelState: PeerChannelState = 'idle';
  private networkOnline: boolean =
    typeof navigator !== 'undefined' ? navigator.onLine : true;

  private readonly callbacks: ReceiverCallbacks;

  private readonly handleOnline = () => {
    this.networkOnline = true;
    this.emitDiagnostics();
  };

  private readonly handleOffline = () => {
    this.networkOnline = false;
    this.emitDiagnostics();
  };

  constructor(callbacks: ReceiverCallbacks) {
    this.callbacks = callbacks;
    if (typeof window !== 'undefined') {
      window.addEventListener('online', this.handleOnline);
      window.addEventListener('offline', this.handleOffline);
    }
    this.emitDiagnostics();
  }

  private emitDiagnostics(): void {
    this.callbacks.onDiagnosticsChange?.({
      senderDevice: this.senderDevice,
      receiverDevice: this.localDevice,
      signalingState: this.signalingState,
      peerChannelState: this.peerChannelState,
      networkOnline: this.networkOnline,
    });
  }

  private scheduleExpirationTimer(expiresAt: number): void {
    this.clearExpirationTimer();
    const delayMs = Math.max(0, expiresAt - Date.now());
    this.expirationTimer = window.setTimeout(() => {
      if (this.disposed || this.cancelled) return;
      if (this.peerChannelState === 'streaming') return;
      this.handleExpiration('Transfer session expired due to inactivity.');
    }, delayMs + 250);
  }

  private clearExpirationTimer(): void {
    if (this.expirationTimer !== null) {
      window.clearTimeout(this.expirationTimer);
      this.expirationTimer = null;
    }
  }

  private clearDisconnectGraceTimer(): void {
    if (this.disconnectGraceTimer !== null) {
      window.clearTimeout(this.disconnectGraceTimer);
      this.disconnectGraceTimer = null;
    }
  }

  private revokeSavedObjectUrls(): void {
    for (const url of this.savedObjectUrls) {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // Ignore revocation errors
      }
    }
    this.savedObjectUrls = [];
  }

  public async connectWithCode(formattedOrRawCode: string): Promise<void> {
    this.cleanupAllResources();
    this.revokeSavedObjectUrls();
    this.cancelled = false;
    this.disposed = false;
    this.senderDevice = null;
    this.peerChannelState = 'idle';

    const cleanCode = formattedOrRawCode.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (cleanCode.length !== 8) {
      this.signalingState = 'disconnected';
      this.emitDiagnostics();
      this.callbacks.onStateChange(
        'invalid_code',
        'Transfer code must be exactly 8 uppercase alphanumeric characters.',
      );
      return;
    }

    if (!this.networkOnline) {
      this.signalingState = 'error';
      this.emitDiagnostics();
      this.callbacks.onStateChange(
        'connection_failed',
        'Your device is offline. Reconnect to the internet and try again.',
      );
      return;
    }

    this.signalingState = 'connecting';
    this.emitDiagnostics();
    this.callbacks.onStateChange('connecting', 'Connecting to signaling server...');

    try {
      const signalingUrl = await resolveSignalingBaseUrl();
      if (this.disposed) return;
      this.resolvedSignalingUrl = signalingUrl;

      const socket = createSignalingSocket(signalingUrl);
      this.socket = socket;
      this.bindSocketListeners(socket);

      await isSocketConnectedPromise(socket, signalingUrl);
      if (this.disposed) return;

      this.signalingState = 'connected';
      this.emitDiagnostics();

      const joinRes = await emitWithAck<{
        code: string;
        authToken: string;
        files: Array<{ name: string; size: number; type: string }>;
        senderDevice?: PeerDeviceInfo | null;
        expiresAt?: number;
      }>(socket, 'session:join', {
        code: cleanCode,
        device: this.localDevice,
      });

      if (!joinRes.ok || !joinRes.data) {
        const errCode = joinRes.error?.code;
        if (errCode === 'NOT_FOUND_OR_EXPIRED') {
          this.cleanupAllResources();
          this.signalingState = 'expired';
          this.emitDiagnostics();
          this.callbacks.onStateChange(
            'expired',
            joinRes.error?.message || 'Transfer code is invalid or has expired.',
          );
          return;
        }
        throw new Error(joinRes.error?.message || 'Unable to join transfer session.');
      }

      this.sessionCode = joinRes.data.code;
      this.authToken = joinRes.data.authToken;
      this.senderDevice = joinRes.data.senderDevice ?? {
        label: 'Remote Sender Device',
        category: 'unknown',
      };
      if (joinRes.data.expiresAt) {
        this.scheduleExpirationTimer(joinRes.data.expiresAt);
        this.callbacks.onSessionMeta?.(joinRes.data.expiresAt);
      }
      this.emitDiagnostics();

      if (Array.isArray(joinRes.data.files) && joinRes.data.files.length > 0) {
        this.totalManifestFiles = joinRes.data.files.length;
        this.totalManifestBytes = joinRes.data.files.reduce((sum, f) => sum + f.size, 0);
        this.fileProgressStates = joinRes.data.files.map((f, index) => ({
          index,
          name: f.name,
          size: f.size,
          transferredBytes: 0,
          percentage: 0,
          status: 'queued',
        }));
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
      this.signalingState = 'error';
      this.cleanupAllResources();
      this.emitDiagnostics();
      this.callbacks.onStateChange('connection_failed', msg);
    }
  }

  public acceptAndDownload(): void {
    if (!this.dc || this.dc.readyState !== 'open') {
      this.peerChannelState = 'failed';
      this.emitDiagnostics();
      this.callbacks.onStateChange(
        'connection_failed',
        'WebRTC DataChannel is not open. Please retry connecting.',
      );
      return;
    }

    this.clearExpirationTimer();
    this.totalReceivedBytes = 0;
    this.completedFilesCount = 0;
    this.transferStartTime = performance.now();
    this.windowStartTime = this.transferStartTime;
    this.windowBytes = 0;
    this.smoothedSpeedBps = 0;
    this.lastEmitTime = 0;

    if (this.fileProgressStates.length > 0) {
      this.fileProgressStates = this.fileProgressStates.map((item) => ({
        ...item,
        transferredBytes: 0,
        percentage: 0,
        status: 'queued',
      }));
    }

    this.peerChannelState = 'streaming';
    this.emitDiagnostics();
    this.callbacks.onStateChange('transferring', 'Receiving files directly from sender...');
    this.emitProgress(true);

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
    this.signalingState = 'disconnected';
    this.peerChannelState = 'closed';
    this.senderDevice = null;
    this.emitDiagnostics();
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
    this.revokeSavedObjectUrls();
    this.senderDevice = null;
    this.signalingState = 'disconnected';
    this.peerChannelState = 'idle';
    this.emitDiagnostics();
    this.callbacks.onManifest([]);
    this.callbacks.onStateChange(
      'idle',
      'Waiting for an 8-character uppercase alphanumeric transfer code.',
    );
  }

  public dispose(): void {
    this.disposed = true;
    this.cancelled = true;
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', this.handleOnline);
      window.removeEventListener('offline', this.handleOffline);
    }
    if (this.socket && this.sessionCode && this.authToken) {
      this.socket.emit('session:leave', {
        code: this.sessionCode,
        authToken: this.authToken,
      });
    }
    this.cleanupAllResources();
    this.revokeSavedObjectUrls();
  }

  private emitProgress(force = false): void {
    const now = performance.now();
    if (!force && now - this.lastEmitTime < PROGRESS_EMIT_INTERVAL_MS) return;
    lastEmitTimeSafe: {
      this.lastEmitTime = now;
      break lastEmitTimeSafe;
    }

    const elapsedMs =
      this.transferStartTime > 0 ? Math.max(1, now - this.transferStartTime) : 0;
    const averageBps =
      elapsedMs > 0 ? (this.totalReceivedBytes / elapsedMs) * 1000 : 0;
    const effectiveSpeed = this.smoothedSpeedBps > 0 ? this.smoothedSpeedBps : averageBps;
    const pct =
      this.totalManifestBytes > 0
        ? Math.min(99, Math.floor((this.totalReceivedBytes / this.totalManifestBytes) * 100))
        : 0;

    this.callbacks.onProgress({
      transferredBytes: this.totalReceivedBytes,
      totalBytes: this.totalManifestBytes,
      percentage: pct,
      bytesPerSecond: this.smoothedSpeedBps,
      averageBytesPerSecond: averageBps,
      estimatedRemainingSeconds: computeEtaSeconds(
        this.totalManifestBytes - this.totalReceivedBytes,
        effectiveSpeed,
      ),
      elapsedMs,
      currentFileIndex: Math.max(0, this.activeFileIndex),
      currentFileName: this.activeFileName,
      totalFiles: this.totalManifestFiles,
      completedFilesCount: this.completedFilesCount,
      fileProgress: this.fileProgressStates.map((item) => ({ ...item })),
    });
  }

  private bindSocketListeners(socket: Socket): void {
    socket.on('session:approved', async (notice?: { expiresAt?: number }) => {
      if (this.disposed || this.cancelled) return;
      if (notice?.expiresAt) {
        this.scheduleExpirationTimer(notice.expiresAt);
        this.callbacks.onSessionMeta?.(notice.expiresAt);
      }
      this.peerChannelState = 'negotiating';
      this.emitDiagnostics();
      this.callbacks.onStateChange(
        'connecting',
        'Sender approved. Negotiating WebRTC peer connection...',
      );
      await this.preparePeerConnection();
    });

    socket.on('session:rejected', (notice: { reason?: string }) => {
      if (this.disposed) return;
      this.cleanupAllResources();
      this.signalingState = 'disconnected';
      this.peerChannelState = 'closed';
      this.senderDevice = null;
      this.emitDiagnostics();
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
      this.handleExpiration(notice?.reason || 'Transfer session expired.');
    });

    socket.on('disconnect', () => {
      if (this.disposed || this.cancelled) return;
      this.signalingState = 'disconnected';
      this.emitDiagnostics();
      if (!this.dc || this.dc.readyState !== 'open') {
        this.handleFailure('Disconnected from signaling server before peer channel opened.');
      }
    });
  }

  private async preparePeerConnection(): Promise<void> {
    if (this.pc) return;
    const iceServers = await fetchIceServers(this.resolvedSignalingUrl);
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

    const handleConnState = (state: string) => {
      if (this.disposed || this.cancelled) return;
      if (state === 'connected' || state === 'completed') {
        this.clearDisconnectGraceTimer();
      } else if (state === 'failed') {
        this.clearDisconnectGraceTimer();
        this.handleFailure(
          'Peer-to-peer WebRTC connection failed. Network NAT/firewall may require a TURN server.',
        );
      } else if (state === 'disconnected') {
        this.clearDisconnectGraceTimer();
        this.disconnectGraceTimer = window.setTimeout(() => {
          if (this.disposed || this.cancelled) return;
          if (pc.connectionState === 'disconnected' || pc.iceConnectionState === 'disconnected') {
            this.handleFailure('Peer connection disconnected unexpectedly.');
          }
        }, TRANSIENT_DISCONNECT_GRACE_MS);
      }
    };

    pc.onconnectionstatechange = () => handleConnState(pc.connectionState);
    pc.oniceconnectionstatechange = () => handleConnState(pc.iceConnectionState);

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

    channel.onclose = () => {
      if (!this.cancelled && !this.disposed && this.peerChannelState === 'streaming') {
        this.handleFailure('Sender DataChannel closed before transfer completed.');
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
      this.fileProgressStates = msg.files.map((f) => ({
        index: f.index,
        name: f.name,
        size: f.size,
        transferredBytes: 0,
        percentage: 0,
        status: 'queued',
      }));
      this.peerChannelState = 'connected';
      this.emitDiagnostics();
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

      if (this.fileProgressStates[msg.index]) {
        this.fileProgressStates[msg.index].status = 'transferring';
      }
      this.emitProgress(true);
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
      this.activeFileChunks = [];

      const downloadUrl = URL.createObjectURL(assembledBlob);
      this.savedObjectUrls.push(downloadUrl);
      triggerBrowserBlobDownload(downloadUrl, this.activeFileName);

      if (this.fileProgressStates[msg.index]) {
        this.fileProgressStates[msg.index].transferredBytes = this.activeFileSize;
        this.fileProgressStates[msg.index].percentage = 100;
        this.fileProgressStates[msg.index].status = 'completed';
      }
      this.completedFilesCount += 1;
      this.emitProgress(true);

      this.callbacks.onFileSaved({
        id: `saved-${msg.index}-${Date.now()}`,
        index: msg.index,
        name: this.activeFileName,
        extension: getFileExtension(this.activeFileName),
        size: this.activeFileSize,
        type: this.activeFileMime,
        completedAt: Date.now(),
        downloadUrl,
      });

      const ack: DataChannelControlMessage = { type: 'file-ack', index: msg.index };
      channel.send(JSON.stringify(ack));
      return;
    }

    if (msg.type === 'transfer-complete') {
      const elapsedMs =
        this.transferStartTime > 0 ? Math.max(1, performance.now() - this.transferStartTime) : 1;
      const averageBps = (this.totalManifestBytes / elapsedMs) * 1000;

      this.peerChannelState = 'closed';
      this.emitDiagnostics();

      this.callbacks.onProgress({
        transferredBytes: this.totalManifestBytes,
        totalBytes: this.totalManifestBytes,
        percentage: 100,
        bytesPerSecond: this.smoothedSpeedBps > 0 ? this.smoothedSpeedBps : averageBps,
        averageBytesPerSecond: averageBps,
        estimatedRemainingSeconds: 0,
        elapsedMs,
        currentFileIndex: Math.max(0, this.totalManifestFiles - 1),
        currentFileName: this.activeFileName,
        totalFiles: this.totalManifestFiles,
        completedFilesCount: this.totalManifestFiles,
        fileProgress: this.fileProgressStates.map((item) => ({
          ...item,
          transferredBytes: item.size,
          percentage: 100,
          status: 'completed',
        })),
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
      this.signalingState = 'disconnected';
      this.peerChannelState = 'closed';
      this.senderDevice = null;
      this.emitDiagnostics();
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
    const elapsedWindow = now - this.windowStartTime;
    if (elapsedWindow >= SPEED_WINDOW_MS) {
      const instantBps = (this.windowBytes / elapsedWindow) * 1000;
      this.smoothedSpeedBps =
        this.smoothedSpeedBps > 0
          ? this.smoothedSpeedBps * 0.6 + instantBps * 0.4
          : instantBps;
      this.windowStartTime = now;
      this.windowBytes = 0;
    }

    if (this.activeFileIndex >= 0 && this.fileProgressStates[this.activeFileIndex]) {
      const fileState = this.fileProgressStates[this.activeFileIndex];
      fileState.transferredBytes = Math.min(fileState.size, this.activeFileReceivedBytes);
      fileState.percentage =
        fileState.size > 0
          ? Math.min(99, Math.floor((fileState.transferredBytes / fileState.size) * 100))
          : 100;
    }

    this.emitProgress(false);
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

  private handleExpiration(message: string): void {
    this.cancelled = true;
    this.cleanupAllResources();
    this.signalingState = 'expired';
    this.peerChannelState = 'closed';
    this.senderDevice = null;
    this.emitDiagnostics();
    this.callbacks.onStateChange('expired', message);
  }

  private handleFailure(message: string): void {
    this.cancelled = true;
    this.cleanupAllResources();
    this.signalingState = 'error';
    this.peerChannelState = 'failed';
    this.emitDiagnostics();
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
    this.signalingState = 'disconnected';
    this.peerChannelState = 'closed';
    this.emitDiagnostics();
  }

  private cleanupAllResources(): void {
    this.clearExpirationTimer();
    this.clearDisconnectGraceTimer();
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
      this.pc.oniceconnectionstatechange = null;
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
