import type {
  DeviceCategory,
  FileMetadataSummary,
  PeerDeviceSummary,
  SignalAnswerPayload,
  SignalIceCandidatePayload,
  SignalOfferPayload,
} from '../types/signaling.ts';

const TRANSFER_CODE_REGEX = /^[A-Z0-9]{8}$/;
const AUTH_TOKEN_REGEX = /^[a-f0-9]{64}$/;
const MAX_FILES_PER_SESSION = 50;
const MAX_FILENAME_LENGTH = 255;
const MAX_MIME_LENGTH = 128;
const MAX_DEVICE_LABEL_LENGTH = 48;
const MAX_SDP_LENGTH = 32 * 1024;
const MAX_CANDIDATE_LENGTH = 2048;

export function normalizeCodeInput(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const normalized = raw.toUpperCase().replace(/[\s-]+/g, '').trim();
  if (!TRANSFER_CODE_REGEX.test(normalized)) {
    return null;
  }
  return normalized;
}

export function validateAuthToken(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return AUTH_TOKEN_REGEX.test(trimmed) ? trimmed : null;
}

export function validateDeviceSummary(raw: unknown): PeerDeviceSummary | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const rawLabel = typeof obj.label === 'string' ? obj.label : '';
  const cleanedLabel = rawLabel
    .replace(/[\x00-\x1F\x7F<>]/g, '')
    .trim()
    .slice(0, MAX_DEVICE_LABEL_LENGTH);
  if (!cleanedLabel) return null;

  const rawCategory = obj.category;
  const category: DeviceCategory =
    rawCategory === 'desktop' || rawCategory === 'mobile' || rawCategory === 'tablet'
      ? rawCategory
      : 'unknown';

  return { label: cleanedLabel, category };
}

export function validateFileMetadataList(
  rawFiles: unknown,
): { valid: true; files: FileMetadataSummary[] } | { valid: false; message: string } {
  if (rawFiles === undefined || rawFiles === null) {
    return { valid: true, files: [] };
  }
  if (!Array.isArray(rawFiles)) {
    return { valid: false, message: 'Files metadata must be an array.' };
  }
  if (rawFiles.length > MAX_FILES_PER_SESSION) {
    return {
      valid: false,
      message: `A maximum of ${MAX_FILES_PER_SESSION} files can be listed per session.`,
    };
  }

  const sanitized: FileMetadataSummary[] = [];
  for (const item of rawFiles) {
    if (!item || typeof item !== 'object') {
      return { valid: false, message: 'Each file metadata entry must be an object.' };
    }
    const record = item as Record<string, unknown>;
    if ('data' in record || 'buffer' in record || 'content' in record) {
      return {
        valid: false,
        message: 'File contents are not accepted by the signaling server.',
      };
    }

    const name = typeof record.name === 'string' ? record.name.trim() : '';
    const size = typeof record.size === 'number' ? record.size : NaN;
    const type = typeof record.type === 'string' ? record.type.trim() : 'application/octet-stream';

    if (!name || name.length > MAX_FILENAME_LENGTH) {
      return {
        valid: false,
        message: `Each file name must be between 1 and ${MAX_FILENAME_LENGTH} characters.`,
      };
    }
    if (!Number.isFinite(size) || size <= 0) {
      return {
        valid: false,
        message: 'Each file size must be a positive number of bytes.',
      };
    }
    if (type.length > MAX_MIME_LENGTH) {
      return {
        valid: false,
        message: 'File MIME type exceeds maximum allowed length.',
      };
    }

    sanitized.push({ name, size: Math.floor(size), type: type || 'application/octet-stream' });
  }

  return { valid: true, files: sanitized };
}

export function validateOfferPayload(
  payload: unknown,
): { valid: true; data: SignalOfferPayload } | { valid: false; message: string } {
  if (!payload || typeof payload !== 'object') {
    return { valid: false, message: 'Invalid offer payload.' };
  }
  const obj = payload as Record<string, unknown>;
  const code = normalizeCodeInput(obj.code);
  const authToken = validateAuthToken(obj.authToken);
  if (!code || !authToken) {
    return { valid: false, message: 'Missing valid transfer code or session authorization token.' };
  }

  const sdpObj = obj.sdp as Record<string, unknown> | undefined;
  if (
    !sdpObj ||
    typeof sdpObj !== 'object' ||
    sdpObj.type !== 'offer' ||
    typeof sdpObj.sdp !== 'string' ||
    sdpObj.sdp.length === 0 ||
    sdpObj.sdp.length > MAX_SDP_LENGTH
  ) {
    return { valid: false, message: 'Invalid WebRTC SDP offer payload.' };
  }

  return {
    valid: true,
    data: {
      code,
      authToken,
      sdp: { type: 'offer', sdp: sdpObj.sdp },
    },
  };
}

export function validateAnswerPayload(
  payload: unknown,
): { valid: true; data: SignalAnswerPayload } | { valid: false; message: string } {
  if (!payload || typeof payload !== 'object') {
    return { valid: false, message: 'Invalid answer payload.' };
  }
  const obj = payload as Record<string, unknown>;
  const code = normalizeCodeInput(obj.code);
  const authToken = validateAuthToken(obj.authToken);
  if (!code || !authToken) {
    return { valid: false, message: 'Missing valid transfer code or session authorization token.' };
  }

  const sdpObj = obj.sdp as Record<string, unknown> | undefined;
  if (
    !sdpObj ||
    typeof sdpObj !== 'object' ||
    sdpObj.type !== 'answer' ||
    typeof sdpObj.sdp !== 'string' ||
    sdpObj.sdp.length === 0 ||
    sdpObj.sdp.length > MAX_SDP_LENGTH
  ) {
    return { valid: false, message: 'Invalid WebRTC SDP answer payload.' };
  }

  return {
    valid: true,
    data: {
      code,
      authToken,
      sdp: { type: 'answer', sdp: sdpObj.sdp },
    },
  };
}

export function validateIceCandidatePayload(
  payload: unknown,
): { valid: true; data: SignalIceCandidatePayload } | { valid: false; message: string } {
  if (!payload || typeof payload !== 'object') {
    return { valid: false, message: 'Invalid ICE candidate payload.' };
  }
  const obj = payload as Record<string, unknown>;
  const code = normalizeCodeInput(obj.code);
  const authToken = validateAuthToken(obj.authToken);
  if (!code || !authToken) {
    return { valid: false, message: 'Missing valid transfer code or session authorization token.' };
  }

  const candObj = obj.candidate as Record<string, unknown> | undefined;
  if (
    !candObj ||
    typeof candObj !== 'object' ||
    typeof candObj.candidate !== 'string' ||
    candObj.candidate.length > MAX_CANDIDATE_LENGTH
  ) {
    return { valid: false, message: 'Invalid ICE candidate payload.' };
  }

  const sdpMid =
    candObj.sdpMid === null || candObj.sdpMid === undefined
      ? null
      : typeof candObj.sdpMid === 'string' && candObj.sdpMid.length <= 64
        ? candObj.sdpMid
        : undefined;
  if (sdpMid === undefined) {
    return { valid: false, message: 'Invalid ICE sdpMid value.' };
  }

  const sdpMLineIndex =
    candObj.sdpMLineIndex === null || candObj.sdpMLineIndex === undefined
      ? null
      : typeof candObj.sdpMLineIndex === 'number' &&
          Number.isInteger(candObj.sdpMLineIndex) &&
          candObj.sdpMLineIndex >= 0 &&
          candObj.sdpMLineIndex <= 64
        ? candObj.sdpMLineIndex
        : undefined;
  if (sdpMLineIndex === undefined) {
    return { valid: false, message: 'Invalid ICE sdpMLineIndex value.' };
  }

  return {
    valid: true,
    data: {
      code,
      authToken,
      candidate: {
        candidate: candObj.candidate,
        sdpMid,
        sdpMLineIndex,
      },
    },
  };
}
