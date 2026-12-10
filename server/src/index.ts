import http from 'node:http';
import { Server } from 'socket.io';
import { createApp } from './app.ts';
import { loadConfig } from './config/env.ts';
import { SessionStore } from './services/sessionStore.ts';
import { registerSignalingHandlers } from './socket/registerSignaling.ts';
import type { SessionExpiredNotice } from './types/signaling.ts';
import { createLogger, maskCode } from './utils/logger.ts';

const config = loadConfig();
const logger = createLogger(config.logLevel);
const sessionStore = new SessionStore(config.sessionTtlMs);

const { app, httpRateLimiter } = createApp(config, logger);
const httpServer = http.createServer(app);

const io = new Server(httpServer, {
  path: '/socket.io/',
  transports: ['polling', 'websocket'],
  allowUpgrades: true,
  cors: {
    origin: (origin, callback) => {
      if (!origin) {
        callback(null, true);
        return;
      }
      try {
        const normalizedOrigin = new URL(origin).origin;
        if (config.corsOrigins.includes(normalizedOrigin)) {
          callback(null, true);
          return;
        }
      } catch {
        // Invalid origin header falls through to rejection
      }
      logger.warn('socket.cors_blocked', { origin });
      callback(new Error('Origin not allowed by CORS policy.'));
    },
    methods: ['GET', 'POST'],
    credentials: false,
  },
  maxHttpBufferSize: config.maxHttpBufferSizeBytes,
  pingInterval: 25_000,
  pingTimeout: 20_000,
});

const { pruneRateLimiters } = registerSignalingHandlers(
  io,
  sessionStore,
  config,
  logger,
);

// Periodic cleanup of expired sessions & stale rate-limit buckets
const cleanupTimer = setInterval(() => {
  const expiredSessions = sessionStore.purgeExpiredSessions();
  for (const expired of expiredSessions) {
    const notice: SessionExpiredNotice = {
      code: expired.code,
      reason: 'Transfer session expired due to inactivity.',
    };
    for (const socketId of expired.participantSocketIds) {
      io.to(socketId).emit('session:expired', notice);
      const sock = io.sockets.sockets.get(socketId);
      void sock?.leave(`session:${expired.code}`);
    }
    logger.info('session.expired_cleaned', {
      code: maskCode(expired.code),
      notifiedPeers: expired.participantSocketIds.length,
    });
  }

  httpRateLimiter.pruneExpired();
  pruneRateLimiters();
}, config.cleanupIntervalMs);
cleanupTimer.unref();

httpServer.listen(config.port, '0.0.0.0', () => {
  logger.info('server.started', {
    port: config.port,
    nodeEnv: config.nodeEnv,
    corsOrigins: config.corsOrigins,
    httpsEnforced: config.nodeEnv === 'production' && config.requireHttpsInProd,
    turnConfigured: Boolean(
      config.turnUrls.length > 0 && config.turnUsername && config.turnCredential,
    ),
    sessionTtlMs: config.sessionTtlMs,
    cleanupIntervalMs: config.cleanupIntervalMs,
  });
});

function shutdown(signal: string) {
  logger.info('server.shutdown_initiated', { signal });
  clearInterval(cleanupTimer);

  io.close(() => {
    sessionStore.clearAll();
    httpServer.close((err) => {
      if (err) {
        logger.error('server.shutdown_error', { message: err.message });
        process.exit(1);
      }
      logger.info('server.shutdown_complete');
      process.exit(0);
    });
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

process.on('unhandledRejection', (reason) => {
  logger.error('process.unhandled_rejection', {
    message: reason instanceof Error ? reason.message : String(reason),
  });
});

process.on('uncaughtException', (err) => {
  logger.error('process.uncaught_exception', { message: err.message });
  shutdown('UNCAUGHT_EXCEPTION');
});
