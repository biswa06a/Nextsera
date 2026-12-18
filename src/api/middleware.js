import { prisma } from '../core/db.js';
import { getSession, getValidAccessToken, getManageableGuilds } from './auth.js';
import { createLogger } from '../logger.js';

const log = createLogger('api:middleware');

export const SESSION_COOKIE = 'ne_session';

/** Wrap async route handlers so rejections reach the error middleware. */
export function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

/** Simple in-memory rate limiter keyed by IP. */
export function rateLimit({ windowMs = 60_000, max = 120 } = {}) {
  const hits = new Map();
  return (req, res, next) => {
    const key = req.ip || 'unknown';
    const now = Date.now();
    const entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    entry.count += 1;
    if (entry.count > max) {
      res.set('Retry-After', String(Math.ceil((entry.resetAt - now) / 1000)));
      return res.status(429).json({ error: 'Too many requests. Please slow down.' });
    }
    return next();
  };
}

/** Require a valid session cookie. Attaches req.dashboardUser and req.accessToken. */
export function requireAuth(req, res, next) {
  const sessionId = req.signedCookies?.[SESSION_COOKIE];
  const session = getSession(sessionId);
  if (!session) {
    return res.status(401).json({ error: 'Not authenticated' });
  }

  prisma.dashboardUser
    .findUnique({ where: { discordId: session.discordId } })
    .then(async (user) => {
      if (!user) return res.status(401).json({ error: 'Not authenticated' });
      const accessToken = await getValidAccessToken(user);
      if (!accessToken) return res.status(401).json({ error: 'Session expired' });
      req.dashboardUser = user;
      req.accessToken = accessToken;
      req.sessionId = sessionId;
      return next();
    })
    .catch(next);
}

/**
 * Require the authenticated user to have manage access to the guild in :guildId,
 * and that the bot is present in that guild. Attaches req.guildId and req.guildRow.
 */
export function requireGuildAccess(req, res, next) {
  const guildId = req.params.guildId;
  if (!guildId) return res.status(400).json({ error: 'Missing guild id' });

  getManageableGuilds(req.dashboardUser.discordId, req.accessToken)
    .then(async (guilds) => {
      const allowed = guilds.some((g) => g.id === guildId);
      if (!allowed) return res.status(403).json({ error: 'You do not have permission to manage this server' });

      const guildRow = await prisma.guild.findUnique({ where: { id: guildId } });
      const client = req.app.locals.client;
      const botGuild = client?.guilds?.cache?.get(guildId);
      if (!guildRow && !botGuild) {
        return res.status(404).json({ error: 'The bot is not in that server' });
      }
      req.guildId = guildId;
      req.guildRow = guildRow;
      return next();
    })
    .catch((err) => {
      log.warn('Guild access check failed', { error: err.message });
      return res.status(502).json({ error: 'Could not verify server access with Discord' });
    });
}

/** Central API error handler. */
export function errorHandler(err, req, res, _next) {
  log.error('API error', { path: req.path, method: req.method, error: err.stack || err.message });
  if (res.headersSent) return;
  const status = err.status || 500;
  res.status(status).json({ error: err.expose ? err.message : 'Internal server error' });
}
