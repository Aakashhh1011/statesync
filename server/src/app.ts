import cors from 'cors';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import morgan from 'morgan';
import { env } from './config/env.js';
import { errorHandler } from './middleware/errorHandler.js';
import authRoutes from './routes/authRoutes.js';
import conflictRoutes from './routes/conflictRoutes.js';
import deviceRoutes from './routes/deviceRoutes.js';
import recoveryRoutes from './routes/recoveryRoutes.js';
import stateRoutes from './routes/stateRoutes.js';
import workspaceRoutes from './routes/workspaceRoutes.js';
import { sendError, sendSuccess } from './utils/response.js';

export function createApp() {
  const app = express();

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );

  const allowedOrigins = env.clientOrigin
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes(origin) || env.nodeEnv === 'test') {
          callback(null, true);
        } else {
          callback(null, false);
        }
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: '1mb' }));

  if (env.nodeEnv !== 'test') {
    app.use(morgan('dev'));
  }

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

  app.get('/api/health', (_req, res) => {
    sendSuccess(res, {
      status: 'ok',
      service: 'statesync-api',
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/workspaces', workspaceRoutes);
  app.use('/api/state', stateRoutes);
  app.use('/api/devices', deviceRoutes);
  app.use('/api/conflicts', conflictRoutes);
  app.use('/api/recovery', recoveryRoutes);

  app.use((_req, res) => {
    sendError(res, 'Route not found', 'NOT_FOUND', 404);
  });

  app.use(errorHandler);

  return app;
}
