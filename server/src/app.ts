import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import { buildIceServers, type ServerConfig } from './config/env.ts';
import { createHttpRateLimitMiddleware } from './middleware/rateLimiter.ts';
import type { StructuredLogger } from './utils/logger.ts';

export interface CreateAppOptions {
  /** Set true when mounting Vite/SPA routes downstream so Express does not catch-all 404 */
  mountFrontendMiddleware?: boolean;
}

function getRequestHostCandidates(
  headers: Record<string, string | string[] | undefined>,
  allowForwardedHost: boolean,
): string[] {
  const candidates: string[] = [];
  const rawHost = headers.host;
  if (typeof rawHost === 'string' && rawHost.trim()) {
    candidates.push(rawHost.split(',')[0].trim().toLowerCase());
  }
  if (allowForwardedHost) {
    const rawForwarded = headers['x-forwarded-host'];
    if (typeof rawForwarded === 'string' && rawForwarded.trim()) {
      candidates.push(rawForwarded.split(',')[0].trim().toLowerCase());
    }
  }
  return candidates;
}

export function isRequestOriginAllowed(
  origin: string | undefined,
  headers: Record<string, string | string[] | undefined>,
  config: ServerConfig,
  allowForwardedSameHost = false,
): boolean {
  if (!origin) return true;

  let parsedOrigin: URL;
  try {
    parsedOrigin = new URL(origin);
  } catch {
    return false;
  }

  if (config.corsOrigins.includes(parsedOrigin.origin)) {
    return true;
  }

  const originHost = parsedOrigin.host.toLowerCase();
  const hostCandidates = getRequestHostCandidates(headers, allowForwardedSameHost);
  if (hostCandidates.includes(originHost)) {
    return true;
  }

  if (allowForwardedSameHost) {
    const originHostname = parsedOrigin.hostname.toLowerCase();
    const isLoopback = originHostname === 'localhost' || originHostname === '127.0.0.1';
    if (isLoopback && hostCandidates.some((h) => h === 'localhost' || h === '127.0.0.1')) {
      return true;
    }
  }

  return false;
}

export function createOriginCorsMiddleware(
  config: ServerConfig,
  logger: StructuredLogger,
  options: { allowForwardedSameHost?: boolean; methods?: string[] } = {},
) {
  const allowForwarded = Boolean(options.allowForwardedSameHost);
  const methods = options.methods ?? ['GET', 'OPTIONS'];

  return cors((req, callback) => {
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
    if (isRequestOriginAllowed(origin, req.headers, config, allowForwarded)) {
      callback(null, {
        origin: true,
        methods,
        credentials: false,
        maxAge: 600,
      });
      return;
    }

    logger.warn('http.cors_blocked', { origin });
    callback(new Error('Origin not allowed by CORS policy.'));
  });
}

export function createApp(
  config: ServerConfig,
  logger: StructuredLogger,
  options: CreateAppOptions = {},
) {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // Security headers + optional HTTPS enforcement in production
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (!options.mountFrontendMiddleware) {
      res.setHeader('X-Frame-Options', 'DENY');
    }
    res.setHeader('Referrer-Policy', 'no-referrer');

    if (
      config.nodeEnv === 'production' &&
      config.requireHttpsInProd &&
      req.headers['x-forwarded-proto'] &&
      req.headers['x-forwarded-proto'] !== 'https'
    ) {
      const host = req.headers.host;
      if (host) {
        res.redirect(308, `https://${host}${req.originalUrl}`);
        return;
      }
    }
    next();
  });

  // Environment-configured CORS allowlist + strict same-origin check
  app.use(
    createOriginCorsMiddleware(config, logger, {
      allowForwardedSameHost: Boolean(options.mountFrontendMiddleware),
      methods: ['GET', 'OPTIONS'],
    }),
  );

  // HTTP rate limiter on API/health endpoints
  const { middleware: httpRateLimit, limiter: httpRateLimiter } =
    createHttpRateLimitMiddleware(
      config.httpRateLimitWindowMs,
      config.httpRateLimitMaxRequests,
    );
  app.use('/api', httpRateLimit);
  app.use('/health', httpRateLimit);

  app.use(express.json({ limit: '16kb' }));

  app.get('/health', (_req: Request, res: Response) => {
    res.status(200).json({
      status: 'ok',
      service: 'droplink-signaling',
      timestamp: new Date().toISOString(),
    });
  });

  // Expose STUN and env-configured TURN ICE servers cleanly without hardcoding credentials in client code
  app.get('/api/ice-config', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({
      iceServers: buildIceServers(config),
    });
  });

  if (!options.mountFrontendMiddleware) {
    app.get('/', (_req: Request, res: Response) => {
      res.status(200).json({
        service: 'DropLink Signaling Server',
        status: 'running',
        note: 'Coordinates temporary WebRTC signaling metadata in memory only.',
      });
    });

    app.use((_req: Request, res: Response) => {
      res.status(404).json({
        error: {
          code: 'NOT_FOUND',
          message: 'Requested endpoint does not exist.',
        },
      });
    });
  }

  // Centralized error handler
  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    const isCorsError = err.message.includes('CORS');
    const statusCode = isCorsError ? 403 : 500;

    logger.error('http.request_error', {
      statusCode,
      message: err.message,
    });

    res.status(statusCode).json({
      error: {
        code: isCorsError ? 'CORS_FORBIDDEN' : 'INTERNAL_ERROR',
        message: isCorsError
          ? 'Origin is not permitted.'
          : 'An unexpected server error occurred.',
      },
    });
  });

  return { app, httpRateLimiter };
}
