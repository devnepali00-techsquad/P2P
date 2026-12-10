import type { LogLevel } from '../config/env.ts';

const LEVEL_PRIORITY: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

export interface StructuredLogger {
  debug(event: string, meta?: Record<string, unknown>): void;
  info(event: string, meta?: Record<string, unknown>): void;
  warn(event: string, meta?: Record<string, unknown>): void;
  error(event: string, meta?: Record<string, unknown>): void;
}

/**
 * Redacts private identifiers before writing structured JSON logs.
 */
export function maskCode(code: string): string {
  if (code.length <= 4) return '****';
  return `${code.slice(0, 2)}****${code.slice(-2)}`;
}

function sanitizeMeta(meta?: Record<string, unknown>): Record<string, unknown> | undefined {
  if (!meta) return undefined;
  const cleaned: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(meta)) {
    const lower = key.toLowerCase();
    if (lower.includes('socketid') || lower === 'sdp' || lower === 'token') {
      cleaned[key] = '[REDACTED]';
      continue;
    }
    cleaned[key] = value;
  }
  return cleaned;
}

export function createLogger(minLevel: LogLevel = 'info'): StructuredLogger {
  const threshold = LEVEL_PRIORITY[minLevel];

  const write = (level: LogLevel, event: string, meta?: Record<string, unknown>) => {
    if (LEVEL_PRIORITY[level] < threshold) return;

    const entry = {
      timestamp: new Date().toISOString(),
      level,
      service: 'droplink-signaling',
      event,
      ...sanitizeMeta(meta),
    };

    const line = JSON.stringify(entry);
    if (level === 'error') {
      console.error(line);
    } else if (level === 'warn') {
      console.warn(line);
    } else {
      console.log(line);
    }
  };

  return {
    debug: (event, meta) => write('debug', event, meta),
    info: (event, meta) => write('info', event, meta),
    warn: (event, meta) => write('warn', event, meta),
    error: (event, meta) => write('error', event, meta),
  };
}
