import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { Server } from 'socket.io';
import { createApp } from './server/src/app.ts';
import { loadConfig } from './server/src/config/env.ts';
import { SessionStore } from './server/src/services/sessionStore.ts';
import { registerSignalingHandlers } from './server/src/socket/registerSignaling.ts';
import type { SessionExpiredNotice } from './server/src/types/signaling.ts';
import { createLogger, maskCode } from './server/src/utils/logger.ts';

async function startIntegratedServer() {
  const baseConfig = loadConfig();
  const port = Number.parseInt(process.env.PORT || '3000', 10) || 3000;
  const config = { ...baseConfig, port };

  const logger = createLogger(config.logLevel);
  const sessionStore = new SessionStore(config.sessionTtlMs);

  const { app, httpRateLimiter } = createApp(config, logger, {
    mountFrontendMiddleware: true,
  });

  const httpServer = http.createServer(app);

  const io = new Server(httpServer, {
    cors: {
      origin: (origin, callback) => {
        if (!origin) {
          callback(null, true);
          return;
        }
        if (config.corsOrigins.includes(origin)) {
          callback(null, true);
          return;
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

  if (config.nodeEnv !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(config.port, '0.0.0.0', () => {
    logger.info('server.started', {
      mode: config.nodeEnv === 'production' ? 'production' : 'development',
      port: config.port,
      corsOrigins: config.corsOrigins,
    });
  });

  const shutdown = (signal: string) => {
    logger.info('server.shutdown_initiated', { signal });
    clearInterval(cleanupTimer);
    io.close(() => {
      sessionStore.clearAll();
      httpServer.close(() => {
        process.exit(0);
      });
    });
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

void startIntegratedServer();
