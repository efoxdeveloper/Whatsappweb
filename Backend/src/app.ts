import compression from 'compression';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pinoHttp } from 'pino-http';
import { config } from './config.js';
import { query } from './db/pool.js';
import { errorHandler } from './lib/http.js';
import apiKeyRoutes from './routes/api-keys.routes.js';
import authRoutes from './routes/auth.routes.js';
import contactFieldRoutes from './routes/contact-fields.routes.js';
import contactRoutes from './routes/contacts.routes.js';
import groupRoutes from './routes/groups.routes.js';
import messageRoutes from './routes/messages.routes.js';
import sessionRoutes from './routes/sessions.routes.js';
import settingsRoutes from './routes/settings.routes.js';
import templateRoutes from './routes/templates.routes.js';
import webhookRoutes from './routes/webhooks.routes.js';
import { adminWalletRouter, walletRouter } from './routes/wallet.routes.js';
import adminUserRoutes from './routes/admin-users.routes.js';

export function createApp() {
  const app = express();
  const allowedOrigins = config.CORS_ORIGIN.split(',').map((origin) => origin.trim());

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cors({ origin: allowedOrigins, credentials: true }));
  app.use(compression());
  app.use(express.json({ limit: '1mb' }));
  app.use(pinoHttp({ level: config.NODE_ENV === 'production' ? 'info' : 'silent' }));

  app.get('/health', async (_req, res) => {
    await query('select 1');
    res.json({ ok: true });
  });

  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/api-keys', apiKeyRoutes);
  app.use('/api/v1/contact-fields', contactFieldRoutes);
  app.use('/api/v1/contacts', contactRoutes);
  app.use('/api/v1/groups', groupRoutes);
  app.use('/api/v1/sessions', sessionRoutes);
  app.use('/api/v1/settings', settingsRoutes);
  app.use('/api/v1/messages', messageRoutes);
  app.use('/api/v1/templates', templateRoutes);
  app.use('/api/v1/webhooks', webhookRoutes);
  app.use('/api/v1/wallet', walletRouter);
  app.use('/api/v1/admin/wallet', adminWalletRouter);
  app.use('/api/v1/admin/users', adminUserRoutes);

  const frontendDistDir = findFrontendDistDir();
  if (frontendDistDir) {
    app.use(express.static(frontendDistDir, { index: false }));
    app.get(/.*/, (req, res, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/api/') || req.path === '/health' || req.path.includes('.')) {
        return next();
      }
      return res.sendFile(join(frontendDistDir, 'index.html'));
    });
  }

  app.use(errorHandler);
  return app;
}

function findFrontendDistDir() {
  const backendDistDir = dirname(fileURLToPath(import.meta.url));
  const configuredDir = config.FRONTEND_DIST_DIR ? resolve(config.FRONTEND_DIST_DIR) : undefined;
  const candidates = [
    configuredDir,
    resolve(backendDistDir, '../../Frontend/dist'),
    resolve(backendDistDir, '../../frontend'),
    resolve(process.cwd(), '../Frontend/dist'),
    resolve(process.cwd(), '../frontend'),
  ].filter((candidate): candidate is string => Boolean(candidate));

  return candidates.find((candidate) => existsSync(join(candidate, 'index.html')));
}
