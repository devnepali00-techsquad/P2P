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

async function probeHealthEndpoint(
  baseUrl: string,
  timeoutMs: number,
  expectedService?: string,
): Promise<{ reachable: boolean; status?: number }> {
  if (typeof fetch === 'undefined') {
    return { reachable: false };
  }
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const sameOrigin = typeof window !== 'undefined' && baseUrl === window.location.origin;
    const response = await fetch(`${baseUrl}/health`, {
      method: 'GET',
      mode: sameOrigin ? 'same-origin' : 'cors',
      credentials: sameOrigin ? 'same-origin' : 'omit',
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!response.ok) {
      return { reachable: false, status: response.status };
    }
    if (expectedService) {
      const contentType = response.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        return { reachable: false, status: response.status };
      }
      const data = (await response.json()) as { service?: string };
      return {
        reachable: data?.service === expectedService,
        status: response.status,
      };
    }
    return { reachable: true, status: response.status };
  } catch {
    return { reachable: false };
  } finally {
    window.clearTimeout(timer);
  }
}

export async function resolveSignalingBaseUrl(): Promise<string> {
  if (typeof window === 'undefined') {
    return getSignalingBaseUrl();
  }

  const sameOrigin = window.location.origin;
  const configured = getSignalingBaseUrl();

  if (configured === sameOrigin) {
    return sameOrigin;
  }

  // Check if the current host serves the integrated DropLink signaling backend (e.g., AI Studio / local dev).
  const localBackend = await probeHealthEndpoint(sameOrigin, 2000, 'droplink-signaling');
  if (localBackend.reachable) {
    // Prefer configured external signaling server only if it is reachable and allows this origin.
    const externalBackend = await probeHealthEndpoint(configured, 2500, 'droplink-signaling');
    return externalBackend.reachable ? configured : sameOrigin;
  }

  // Static frontend deployment (e.g., Vercel): always connect to VITE_SIGNALING_URL.
  return configured;
}

export async function diagnoseSignalingError(baseUrl: string, err: Error): Promise<string> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return 'Your device appears to be offline. Reconnect to the internet and try again.';
  }

  const raw = (err.message || '').trim();
  const lower = raw.toLowerCase();
  if (lower.includes('cors')) {
    return 'Signaling connection blocked by server CORS policy. Ensure this site URL is listed in CORS_ORIGIN.';
  }

  if (raw && lower !== 'websocket error' && lower !== 'xhr poll error') {
    return raw;
  }

  const probe = await probeHealthEndpoint(baseUrl, 2500, 'droplink-signaling');
  if (probe.status === 403) {
    const originHint = typeof window !== 'undefined' ? window.location.origin : 'this site';
    return `Signaling server at ${baseUrl} rejected ${originHint} (HTTP 403). Verify CORS_ORIGIN includes ${originHint}.`;
  }

  if (probe.reachable) {
    return `Signaling socket handshake failed at ${baseUrl} (${raw || 'transport error'}). Check WebSocket proxy support and retry.`;
  }

  const configured = import.meta.env.VITE_SIGNALING_URL?.trim();
  if (!configured && typeof window !== 'undefined' && baseUrl === window.location.origin) {
    return `No DropLink signaling server was found at ${baseUrl}. Set VITE_SIGNALING_URL in your frontend deployment (for example, to your Render backend URL) and redeploy.`;
  }

  if (typeof window !== 'undefined' && baseUrl !== window.location.origin) {
    return `Unable to reach signaling server at ${baseUrl}. Ensure the server is running and CORS_ORIGIN includes ${window.location.origin}.`;
  }

  return 'Unable to reach the signaling server. Check your network connection or signaling server URL and retry.';
}

export async function fetchIceServers(resolvedBaseUrl?: string): Promise<RTCIceServer[]> {
  const baseUrl = resolvedBaseUrl ?? (await resolveSignalingBaseUrl());
  const sameOrigin = typeof window !== 'undefined' && baseUrl === window.location.origin;
  try {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 4000);
    const response = await fetch(`${baseUrl}/api/ice-config`, {
      method: 'GET',
      mode: sameOrigin ? 'same-origin' : 'cors',
      credentials: sameOrigin ? 'same-origin' : 'omit',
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

export function createSignalingSocket(resolvedBaseUrl?: string): Socket {
  const baseUrl = resolvedBaseUrl ?? getSignalingBaseUrl();
  const sameOrigin = typeof window !== 'undefined' && baseUrl === window.location.origin;
  const isSecurePage =
    typeof window !== 'undefined' && window.location.protocol === 'https:';

  return io(baseUrl, {
    path: '/socket.io/',
    transports: ['polling', 'websocket'],
    tryAllTransports: true,
    withCredentials: sameOrigin,
    secure: isSecurePage || baseUrl.startsWith('https://'),
    autoConnect: true,
    reconnection: true,
    reconnectionAttempts: 3,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 3000,
    timeout: 20000,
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
