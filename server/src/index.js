import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import mongoose from 'mongoose';
import { env } from './config/env.js';
import { errorHandler, notFound } from './utils/errors.js';
import authRoutes from './routes/auth.js';
import publicRoutes from './routes/public.js';
import staffRoutes from './routes/staff.js';
import adminRoutes from './routes/admin.js';
import ownerRoutes from './routes/owner.js';
import { closeRealtime, initRealtime } from './services/realtime.js';
import { sweepExpired } from './services/queueService.js';
import User from './models/User.js';
import { seedDatabase } from './seed.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const startedAt = Date.now();

export function createApp() {
  const app = express();
  if (env.trustProxy) app.set('trust proxy', env.trustProxy);
  app.disable('x-powered-by');

  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: true,
        directives: {
          'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          'font-src': ["'self'", 'https://fonts.gstatic.com', 'data:'],
          'img-src': ["'self'", 'data:'],
          'connect-src': ["'self'", 'ws:', 'wss:'],
        },
      },
    })
  );
  app.use(cors({ origin: env.clientOrigins, credentials: false }));
  app.use(express.json({ limit: '100kb' }));
  // API data is live (counter status, queues, tokens): never let a browser or proxy reuse an old response.
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  if (!env.isProd) app.use(morgan('dev'));

  app.use(
    '/api',
    rateLimit({
      windowMs: 60 * 1000,
      limit: 300,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      message: { message: 'Too many requests. Please slow down.' },
    })
  );

  // Health / uptime (feeds the "system uptime" KPI and container health checks)
  app.get('/api/health', (req, res) => {
    const dbReady = mongoose.connection.readyState === 1;
    res.status(dbReady ? 200 : 503).json({
      status: dbReady ? 'ok' : 'degraded',
      database: dbReady ? 'connected' : 'disconnected',
      uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
      time: new Date().toISOString(),
    });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/public', publicRoutes);
  app.use('/api/staff', staffRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/owner', ownerRoutes);
  app.use('/api', notFound);

  // Serve the built React app when present (single-container / production deployment)
  const clientDist = path.resolve(__dirname, '../../client/dist');
  if (fs.existsSync(path.join(clientDist, 'index.html'))) {
    app.use(express.static(clientDist, { maxAge: env.isProd ? '1h' : 0, index: false }));
    app.get(/^(?!\/api|\/socket\.io).*/, (req, res) => res.sendFile(path.join(clientDist, 'index.html')));
  }

  app.use(errorHandler);
  return app;
}

async function main() {
  mongoose.set('strictQuery', true);
  await mongoose.connect(env.mongoUri, { serverSelectionTimeoutMS: 8000 });
  console.log(`MongoDB connected (${mongoose.connection.name})`);

  // Make sure unique indexes (conflict-free token numbers, etc.) exist before taking traffic.
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));

  if (env.seedOnStart && (await User.countDocuments()) === 0) {
    console.log('Empty database detected - seeding demo data');
    await seedDatabase({ demo: env.seedDemoHistory });
  }

  const app = createApp();
  const server = http.createServer(app);
  // Keep idle connections open longer than the dev proxy/browser does, so the first request after a pause is not reset.
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;
  initRealtime(server, env.clientOrigins);

  const sweep = () => sweepExpired().then((n) => n && console.log(`Expired ${n} stale token(s) from previous days`)).catch(console.error);
  await sweep();
  const sweepTimer = setInterval(sweep, 60 * 60 * 1000);

  server.listen(env.port, () => console.log(`JanKram server listening on http://localhost:${env.port}`));

  const shutdown = async (signal) => {
    console.log(`${signal} received - shutting down`);
    clearInterval(sweepTimer);
    closeRealtime();
    server.close(async () => {
      await mongoose.disconnect();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((err) => {
  console.error('Failed to start server:', err.message);
  process.exit(1);
});