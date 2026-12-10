export type ThemeMode = 'light' | 'dark';

export type TransferRole = 'sender' | 'receiver';

export type DeviceCategory = 'desktop' | 'mobile' | 'tablet' | 'unknown';

export interface PeerDeviceInfo {
  label: string;
  category: DeviceCategory;
}

export type SignalingLinkState =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'expired'
  | 'error';

export type PeerChannelState =
  | 'idle'
  | 'negotiating'
  | 'connected'
  | 'streaming'
  | 'closed'
  | 'failed';

export interface PeerStatusSnapshot {
  senderDevice: PeerDeviceInfo | null;
  receiverDevice: PeerDeviceInfo | null;
  signalingState: SignalingLinkState;
  peerChannelState: PeerChannelState;
  networkOnline: boolean;
}

export type ConnectionPhase =
  | 'idle'
  | 'staging'
  | 'awaiting_signaling'
  | 'invalid_code';

export type ReceiveConnectionState =
  | 'idle'
  | 'awaiting_approval'
  | 'connecting'
  | 'connected'
  | 'transferring'
  | 'completed'
  | 'cancelled'
  | 'expired'
  | 'invalid_code'
  | 'connection_failed';

export type SendTransferPhase =
  | 'idle'
  | 'creating_session'
  | 'waiting_for_receiver'
  | 'pending_approval'
  | 'connecting'
  | 'connected_waiting_accept'
  | 'transferring'
  | 'completed'
  | 'cancelled'
  | 'expired'
  | 'failed';

export type FileTransferStatus =
  | 'queued'
  | 'transferring'
  | 'completed'
  | 'cancelled'
  | 'failed';

export interface FileTransferProgress {
  index: number;
  name: string;
  size: number;
  transferredBytes: number;
  percentage: number;
  status: FileTransferStatus;
}

export interface IncomingFileItem {
  id: string;
  index: number;
  name: string;
  extension: string;
  size: number;
  type: string;
}

export interface CompletedReceivedFile {
  id: string;
  index: number;
  name: string;
  extension: string;
  size: number;
  type: string;
  completedAt: number;
  downloadUrl?: string;
}

export interface TransferProgressMetrics {
  transferredBytes: number;
  totalBytes: number;
  percentage: number;
  bytesPerSecond: number;
  averageBytesPerSecond: number;
  estimatedRemainingSeconds: number | null;
  elapsedMs: number;
  currentFileIndex: number;
  currentFileName: string;
  totalFiles: number;
  completedFilesCount: number;
  fileProgress: FileTransferProgress[];
}

export interface StagedFile {
  id: string;
  name: string;
  extension: string;
  size: number;
  type: string;
  lastModified: number;
  /** Native File handle used by WebRTC DataChannel chunking */
  fileRef?: File;
}

export interface InvalidFileIssue {
  id: string;
  fileName: string;
  reason: string;
}

export type SendWorkspaceView = 'queue' | 'session';

export interface InterruptedSessionSnapshot {
  role: TransferRole;
  code: string | null;
  phase: string;
  files: Array<{ name: string; size: number; type: string }>;
  expiresAt: number | null;
  updatedAt: number;
}
