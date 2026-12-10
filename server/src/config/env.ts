import dotenv from 'dotenv';
import path from 'node:path';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface IceServerEntry {
  urls: string | string[];
  username?: string;
  credential?: string;
}

export interface ServerConfig {
  port: number;
  nodeEnv: string;
  corsOrigins: string[];
  sessionTtlMs: number;
  cleanupIntervalMs: number;
  httpRateLimitWindowMs: number;
  httpRateLimitMaxRequests: number;
  socketMaxConnectionsPerIp: number;
  socketMaxJoinAttemptsPerMin: number;
  socketMaxEventsPerMin: number;
  maxHttpBufferSizeBytes: number;
  logLevel: LogLevel;
  stunUrls: string[];
  turnUrls: string[];
  turnUsername: string;
  turnCredential: string;
  requireHttpsInProd: boolean;
}

function parsePositiveInt(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function normalizeOriginEntry(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed || trimmed === '*') return '';
  const withScheme = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(trimmed)
      ? `http://${trimmed}`
      : `https://${trimmed}`;
  try {
    return new URL(withScheme).origin;
  } catch {
    return trimmed;
  }
}

function parseCsvList(raw: string | undefined, fallback: string[], normalizeOrigins = false): string[] {
  if (!raw || !raw.trim()) return fallback;
  const items = raw
    .split(',')
    .map((entry) => (normalizeOrigins ? normalizeOriginEntry(entry) : entry.trim()))
    .filter((entry) => entry.length > 0 && entry !== '*');
  return Array.from(new Set(items));
}

function parseLogLevel(raw: string | undefined): LogLevel {
  if (raw === 'debug' || raw === 'info' || raw === 'warn' || raw === 'error') {
    return raw;
  }
  return 'info';
}

export function buildIceServers(config: ServerConfig): IceServerEntry[] {
  const servers: IceServerEntry[] = [];

  if (config.stunUrls.length > 0) {
    servers.push({ urls: config.stunUrls });
  }

  if (config.turnUrls.length > 0 && config.turnUsername && config.turnCredential) {
    servers.push({
      urls: config.turnUrls,
      username: config.turnUsername,
      credential: config.turnCredential,
    });
  }

  return servers;
}

export function loadConfig(): ServerConfig {
  const defaultOrigins = ['http://localhost:3000', 'http://127.0.0.1:3000'];
  const appUrl = process.env.APP_URL?.trim();
  if (appUrl && /^https?:\/\//i.test(appUrl)) {
    try {
      defaultOrigins.push(new URL(appUrl).origin);
    } catch {
      // Ignore malformed APP_URL
    }
  }

  return {
    port: parsePositiveInt(process.env.PORT, 4000),
    nodeEnv: process.env.NODE_ENV?.trim() || 'development',
    corsOrigins: parseCsvList(
      process.env.CORS_ORIGIN,
      Array.from(new Set(defaultOrigins)),
      true,
    ),
    sessionTtlMs: parsePositiveInt(process.env.SESSION_TTL_MS, 15 * 60 * 1000),
    cleanupIntervalMs: parsePositiveInt(process.env.CLEANUP_INTERVAL_MS, 30 * 1000),
    httpRateLimitWindowMs: parsePositiveInt(process.env.RATE_LIMIT_WINDOW_MS, 60 * 1000),
    httpRateLimitMaxRequests: parsePositiveInt(process.env.RATE_LIMIT_MAX_REQUESTS, 60),
    socketMaxConnectionsPerIp: parsePositiveInt(process.env.SOCKET_MAX_CONNECTIONS_PER_IP, 15),
    socketMaxJoinAttemptsPerMin: parsePositiveInt(process.env.SOCKET_MAX_JOIN_ATTEMPTS_PER_MIN, 12),
    socketMaxEventsPerMin: parsePositiveInt(process.env.SOCKET_MAX_EVENTS_PER_MIN, 180),
    maxHttpBufferSizeBytes: parsePositiveInt(process.env.MAX_SIGNAL_BUFFER_BYTES, 64 * 1024),
    logLevel: parseLogLevel(process.env.LOG_LEVEL),
    stunUrls: parseCsvList(process.env.STUN_URLS, [
      'stun:stun.l.google.com:19302',
      'stun:stun1.l.google.com:19302',
    ]),
    turnUrls: parseCsvList(process.env.TURN_URLS, []),
    turnUsername: process.env.TURN_USERNAME?.trim() || '',
    turnCredential: process.env.TURN_CREDENTIAL?.trim() || '',
    requireHttpsInProd: process.env.REQUIRE_HTTPS_IN_PROD === 'true',
  };
}
