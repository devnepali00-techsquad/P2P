export type PeerRole = 'sender' | 'receiver';

export type SessionStatus = 'waiting' | 'pending_approval' | 'active';

export type DeviceCategory = 'desktop' | 'mobile' | 'tablet' | 'unknown';

export interface PeerDeviceSummary {
  label: string;
  category: DeviceCategory;
}

export interface FileMetadataSummary {
  name: string;
  size: number;
  type: string;
}

export interface TransferSession {
  code: string;
  status: SessionStatus;
  senderSocketId: string;
  senderAuthToken: string;
  senderDevice: PeerDeviceSummary | null;
  receiverSocketId: string | null;
  receiverAuthToken: string | null;
  receiverDevice: PeerDeviceSummary | null;
  files: FileMetadataSummary[];
  createdAt: number;
  lastActivityAt: number;
  expiresAt: number;
}

export interface SessionCreatedPayload {
  code: string;
  authToken: string;
  expiresAt: number;
  ttlMs: number;
  note: string;
}

export interface SessionJoinedPayload {
  code: string;
  authToken: string;
  role: PeerRole;
  status: SessionStatus;
  files: FileMetadataSummary[];
  senderDevice: PeerDeviceSummary | null;
  expiresAt: number;
  note: string;
}

export interface ReceiverRequestedNotice {
  code: string;
  requestedAt: number;
  receiverDevice: PeerDeviceSummary | null;
  note: string;
}

export interface SessionApprovedNotice {
  code: string;
  approvedAt: number;
  expiresAt: number;
}

export interface SessionRejectedNotice {
  code: string;
  reason: string;
}

export interface PeerDisconnectedNotice {
  code: string;
  disconnectedRole: PeerRole;
  reason: string;
}

export interface SessionExpiredNotice {
  code: string;
  reason: string;
}

export interface SignalOfferPayload {
  code: string;
  authToken: string;
  sdp: {
    type: 'offer';
    sdp: string;
  };
}

export interface SignalAnswerPayload {
  code: string;
  authToken: string;
  sdp: {
    type: 'answer';
    sdp: string;
  };
}

export interface SignalIceCandidatePayload {
  code: string;
  authToken: string;
  candidate: {
    candidate: string;
    sdpMid?: string | null;
    sdpMLineIndex?: number | null;
  };
}

export interface AckResponse<T = undefined> {
  ok: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
  };
}
