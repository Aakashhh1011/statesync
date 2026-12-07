
import cors from 'cors';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import morgan from 'morgan';

import { env } from './config/env.js';
import { errorHandler } from './middleware/errorHandler.js';
import { prisma } from './prisma/client.js';

import authRoutes from './routes/authRoutes.js';
import conflictRoutes from './routes/conflictRoutes.js';
import deviceRoutes from './routes/deviceRoutes.js';
import recoveryRoutes from './routes/recoveryRoutes.js';
import stateRoutes from './routes/stateRoutes.js';
import workspaceRoutes from './routes/workspaceRoutes.js';

import { sendError, sendSuccess } from './utils/response.js';

export function createApp() {
  const app = express();

  // Security
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );

  // CORS
  const allowedOrigins = env.clientOrigin
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  app.use(
    cors({
      origin: (origin, callback) => {
        if (
          !origin ||
          allowedOrigins.includes(origin) ||
          env.nodeEnv === 'test'
        ) {
          callback(null, true);
        } else {
          callback(null, false);
        }
      },
      credentials: true,
    })
  );

  // Middleware
  app.use(express.json({ limit: '1mb' }));

  if (env.nodeEnv !== 'test') {
    app.use(morgan('dev'));
  }

  // Root endpoint
  app.get('/', (_req, res) => {
    return sendSuccess(res, {
      service: 'StateSync API',
      status: 'running',
      message: 'StateSync backend is running successfully',
    });
  });

  // Basic health check
  const healthCheck = (_req: express.Request, res: express.Response) => {
    return sendSuccess(res, {
      status: 'ok',
      service: 'statesync-api',
      timestamp: new Date().toISOString(),
    });
  };

  app.get('/health', healthCheck);
  app.get('/api/health', healthCheck);

  // Database health check
  const databaseHealthCheck = async (
    _req: express.Request,
    res: express.Response
  ) => {
    try {
      await prisma.$queryRaw`SELECT 1`;

      return sendSuccess(res, {
        status: 'ok',
        service: 'statesync-api',
        database: 'connected',
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      console.error('Database health check failed:', error);

      return res.status(503).json({
        success: false,
        status: 'error',
        service: 'statesync-api',
        database: 'disconnected',
        message: 'Database connection failed',
        timestamp: new Date().toISOString(),
      });
    }
  };

  app.get('/health/db', databaseHealthCheck);
  app.get('/api/health/db', databaseHealthCheck);

  // API rate limiting
  const limiter = rateLimit({
    windowMs: env.rateLimitWindowMs,
    max: env.rateLimitMax,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      error: {
        message: 'Too many requests, please try again later.',
        code: 'RATE_LIMITED',
      },
    },
  });

  app.use('/api', limiter);

  // API routes
  app.use('/api/auth', authRoutes);
  app.use('/api/workspaces', workspaceRoutes);
  app.use('/api/state', stateRoutes);
  app.use('/api/devices', deviceRoutes);
  app.use('/api/conflicts', conflictRoutes);
  app.use('/api/recovery', recoveryRoutes);

  // 404 handler - must remain after all routes
  app.use((_req, res) => {
    return sendError(res, 'Route not found', 'NOT_FOUND', 404);
  });

  // Global error handler - must remain last
  app.use(errorHandler);

  return app;
}
