import express from 'express';
import cookieParser from 'cookie-parser';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { config } from '../config.js';
import { createLogger } from '../logger.js';
import { rateLimit, errorHandler } from './middleware.js';

import authRouter from './routes/auth.js';
import guildsRouter from './routes/guilds.js';
import moderationRouter from './routes/moderation.js';
import automodRouter from './routes/automod.js';
import welcomeRouter from './routes/welcome.js';
import rolesRouter from './routes/roles.js';
import channelsRouter from './routes/channels.js';
import giveawaysRouter from './routes/giveaways.js';
import ticketsRouter from './routes/tickets.js';
import logsRouter from './routes/logs.js';

const log = createLogger('api:server');
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dashboardDist = path.resolve(__dirname, '../../dashboard/dist');

/**
 * Build the Express application. Exported separately so tests can mount it
 * without opening a port.
 */
export function createApp(client) {
  const app = express();
  app.locals.client = client ?? null;
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser(config.api.sessionSecret));

  // Coarse global rate limit; auth routes get a stricter one.
  app.use('/api', rateLimit({ windowMs: 60_000, max: 300 }));

  app.get('/api/health', (req, res) => {
    res.json({
      ok: true,
      uptime: Math.floor(process.uptime()),
      botReady: Boolean(client?.isReady?.()),
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/auth', rateLimit({ windowMs: 60_000, max: 60 }), authRouter);

  // All guild-scoped routers share the /api/guilds prefix and are themselves
  // protected by requireAuth + requireGuildAccess.
  app.use('/api/guilds', guildsRouter);
  app.use('/api/guilds', moderationRouter);
  app.use('/api/guilds', automodRouter);
  app.use('/api/guilds', welcomeRouter);
  app.use('/api/guilds', rolesRouter);
  app.use('/api/guilds', channelsRouter);
  app.use('/api/guilds', giveawaysRouter);
  app.use('/api/guilds', ticketsRouter);
  app.use('/api/guilds', logsRouter);

  // Unknown API routes return JSON rather than the SPA shell.
  app.use('/api', (req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  // Serve the built dashboard (if present) with an SPA fallback.
  if (fs.existsSync(dashboardDist)) {
    app.use(express.static(dashboardDist, { index: false, maxAge: '1h' }));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) return next();
      res.sendFile(path.join(dashboardDist, 'index.html'));
    });
  } else {
    app.get('/', (req, res) => {
      res
        .status(200)
        .type('text/plain')
        .send("NEXT'S ERA API is running. Build the dashboard with `npm run dashboard:build` to serve the web UI.");
    });
  }

  app.use(errorHandler);
  return app;
}

/**
 * Start the HTTP server. Returns { app, server, close } so the bot can shut
 * down cleanly.
 */
export function startApiServer(client) {
  return new Promise((resolve, reject) => {
    const app = createApp(client);
    const port = config.api.port;
    const server = app.listen(port, () => {
      log.info(`Dashboard API listening on port ${port}`, { dashboardUrl: config.api.dashboardUrl });
      resolve({
        app,
        server,
        close: () =>
          new Promise((res) => {
            server.close(() => res());
          }),
      });
    });
    server.on('error', (err) => {
      log.error('API server failed to start', { error: err.message });
      reject(err);
    });
  });
}

export default createApp;
