export type ThemeMode = 'light' | 'dark';

export type TransferRole = 'sender' | 'receiver';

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
  | 'failed';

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
  name: string;
  size: number;
  type: string;
  completedAt: number;
}

export interface TransferProgressMetrics {
  transferredBytes: number;
  totalBytes: number;
  percentage: number;
  bytesPerSecond: number;
  currentFileIndex: number;
  currentFileName: string;
  totalFiles: number;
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
