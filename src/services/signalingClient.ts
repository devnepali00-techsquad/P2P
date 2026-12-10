import { io, type Socket } from 'socket.io-client';

export interface IceConfigResponse {
  iceServers: RTCIceServer[];
}

const DEFAULT_FALLBACK_ICE_SERVERS: RTCIceServer[] = [
  {
    urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'],
  },
];

export function getSignalingBaseUrl(): string {
  const configured = import.meta.env.VITE_SIGNALING_URL?.trim();
  if (configured) {
    return configured.replace(/\/+$/, '');
  }
  if (typeof window !== 'undefined') {
    return window.location.origin;
  }
  return 'http://localhost:4000';
}

export async function fetchIceServers(): Promise<RTCIceServer[]> {
  const baseUrl = getSignalingBaseUrl();
  try {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 4000);
    const response = await fetch(`${baseUrl}/api/ice-config`, {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    });
    window.clearTimeout(timeout);

    if (!response.ok) {
      return DEFAULT_FALLBACK_ICE_SERVERS;
    }

    const data = (await response.json()) as Partial<IceConfigResponse>;
    if (Array.isArray(data.iceServers) && data.iceServers.length > 0) {
      return data.iceServers;
    }
    return DEFAULT_FALLBACK_ICE_SERVERS;
  } catch {
    return DEFAULT_FALLBACK_ICE_SERVERS;
  }
}

export function createSignalingSocket(): Socket {
  const baseUrl = getSignalingBaseUrl();
  const isSecurePage =
    typeof window !== 'undefined' && window.location.protocol === 'https:';

  return io(baseUrl, {
    transports: ['websocket', 'polling'],
    secure: isSecurePage || baseUrl.startsWith('https://'),
    autoConnect: true,
    reconnection: false,
    timeout: 10000,
  });
}

export interface SignalingAck<T = undefined> {
  ok: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
  };
}

export function emitWithAck<T>(
  socket: Socket,
  event: string,
  payload: unknown,
  timeoutMs = 8000,
): Promise<SignalingAck<T>> {
  return new Promise((resolve) => {
    let settled = false;
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      resolve({
        ok: false,
        error: {
          code: 'TIMEOUT',
          message: 'Signaling server timed out. Please check your connection and retry.',
        },
      });
    }, timeoutMs);

    socket.emit(event, payload, (res: SignalingAck<T>) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(
        res ?? {
          ok: false,
          error: { code: 'EMPTY_ACK', message: 'No response from signaling server.' },
        },
      );
    });
  });
}
