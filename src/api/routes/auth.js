import { Router } from 'express';
import { config } from '../../config.js';
import { prisma } from '../../core/db.js';
import {
  buildOAuthUrl,
  exchangeCode,
  fetchDiscordUser,
  saveTokens,
  createSession,
  destroySession,
  getManageableGuilds,
} from '../auth.js';
import { randomToken } from '../crypto.js';
import { asyncHandler, requireAuth, SESSION_COOKIE } from '../middleware.js';
import { createLogger } from '../../logger.js';

const log = createLogger('api:auth-routes');
const router = Router();

const isProd = config.isProduction;

function cookieOptions(maxAgeMs) {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProd,
    signed: true,
    maxAge: maxAgeMs,
    path: '/',
  };
}

router.get('/login', (req, res) => {
  if (!config.discord.clientId || !config.discord.clientSecret) {
    return res.status(503).json({ error: 'Discord OAuth is not configured on this server.' });
  }
  const state = randomToken(24);
  res.cookie('ne_oauth_state', state, cookieOptions(10 * 60 * 1000));
  return res.redirect(buildOAuthUrl(state));
});

router.get(
  '/callback',
  asyncHandler(async (req, res) => {
    const { code, state } = req.query;
    const expectedState = req.signedCookies?.ne_oauth_state;
    res.clearCookie('ne_oauth_state', { path: '/' });

    if (!code) return res.status(400).send('Missing authorization code.');
    if (!state || !expectedState || state !== expectedState) {
      return res.status(400).send('Invalid OAuth state. Please try logging in again.');
    }

    try {
      const tokenResponse = await exchangeCode(String(code));
      const discordUser = await fetchDiscordUser(tokenResponse.access_token);

      await saveTokens({
        discordId: discordUser.id,
        username: discordUser.username,
        globalName: discordUser.global_name ?? null,
        avatar: discordUser.avatar ?? null,
        tokenResponse,
      });

      const sessionId = createSession(discordUser.id);
      res.cookie(SESSION_COOKIE, sessionId, cookieOptions(7 * 24 * 60 * 60 * 1000));
      return res.redirect(`${config.api.dashboardUrl}/`);
    } catch (err) {
      log.error('OAuth callback failed', { error: err.message });
      return res.status(502).send('Discord login failed. Please try again.');
    }
  }),
);

router.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = req.dashboardUser;
    let guilds = [];
    try {
      const manageable = await getManageableGuilds(user.discordId, req.accessToken);
      const botGuildIds = new Set((req.app.locals.client?.guilds?.cache ?? new Map()).keys());
      const dbGuilds = await prisma.guild.findMany({
        where: { id: { in: manageable.map((g) => g.id) } },
        select: { id: true, name: true, icon: true, memberCount: true },
      });
      const dbMap = new Map(dbGuilds.map((g) => [g.id, g]));
      guilds = manageable.map((g) => ({
        id: g.id,
        name: dbMap.get(g.id)?.name ?? g.name,
        icon: dbMap.get(g.id)?.icon ?? g.icon,
        memberCount: dbMap.get(g.id)?.memberCount ?? 0,
        owner: g.owner,
        botPresent: botGuildIds.size ? botGuildIds.has(g.id) : Boolean(dbMap.get(g.id)),
      }));
    } catch (err) {
      log.warn('Could not load guilds for /me', { error: err.message });
    }

    return res.json({
      user: {
        id: user.discordId,
        username: user.username,
        globalName: user.globalName,
        avatar: user.avatar,
      },
      guilds,
    });
  }),
);

router.post('/logout', (req, res) => {
  const sessionId = req.signedCookies?.[SESSION_COOKIE];
  destroySession(sessionId);
  res.clearCookie(SESSION_COOKIE, { path: '/' });
  return res.json({ ok: true });
});

export default router;
