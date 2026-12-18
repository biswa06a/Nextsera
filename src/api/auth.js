import { config } from '../config.js';
import { prisma } from '../core/db.js';
import { encryptToken, decryptToken, randomToken } from './crypto.js';
import { createLogger } from '../logger.js';

const log = createLogger('api:auth');

const DISCORD_API = 'https://discord.com/api/v10';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const GUILD_CACHE_TTL_MS = 60_000;

// In-memory session store: sessionId -> { discordId, expiresAt }
const sessions = new Map();
// discordId -> { guilds, expiresAt }
const guildCache = new Map();

export function createSession(discordId) {
  const id = randomToken(32);
  sessions.set(id, { discordId, expiresAt: Date.now() + SESSION_TTL_MS });
  return id;
}

export function getSession(sessionId) {
  if (!sessionId) return null;
  const session = sessions.get(sessionId);
  if (!session) return null;
  if (session.expiresAt <= Date.now()) {
    sessions.delete(sessionId);
    return null;
  }
  return session;
}

export function destroySession(sessionId) {
  if (sessionId) sessions.delete(sessionId);
}

export function buildOAuthUrl(state) {
  const params = new URLSearchParams({
    client_id: config.discord.clientId,
    redirect_uri: config.api.oauthRedirectUri,
    response_type: 'code',
    scope: 'identify guilds',
    state,
    prompt: 'consent',
  });
  return `https://discord.com/oauth2/authorize?${params.toString()}`;
}

export async function exchangeCode(code) {
  const body = new URLSearchParams({
    client_id: config.discord.clientId,
    client_secret: config.discord.clientSecret,
    grant_type: 'authorization_code',
    code,
    redirect_uri: config.api.oauthRedirectUri,
  });
  const res = await fetch(`${DISCORD_API}/oauth2/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`OAuth token exchange failed (${res.status}): ${text.slice(0, 200)}`);
  }
  return res.json();
}

export async function fetchDiscordUser(accessToken) {
  const res = await fetch(`${DISCORD_API}/users/@me`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) throw new Error(`Failed to fetch Discord user (${res.status})`);
  return res.json();
}

export async function fetchUserGuilds(accessToken) {
  const res = await fetch(`${DISCORD_API}/users/@me/guilds`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) throw new Error(`Failed to fetch Discord guilds (${res.status})`);
  return res.json();
}

/** Persist OAuth tokens (encrypted) for a dashboard user. */
export async function saveTokens({ discordId, username, globalName, avatar, tokenResponse }) {
  const expiresAt = new Date(Date.now() + (tokenResponse.expires_in ?? 604800) * 1000);
  return prisma.dashboardUser.upsert({
    where: { discordId },
    update: {
      username: username ?? undefined,
      globalName: globalName ?? null,
      avatar: avatar ?? null,
      accessTokenEnc: encryptToken(tokenResponse.access_token),
      refreshTokenEnc: tokenResponse.refresh_token ? encryptToken(tokenResponse.refresh_token) : undefined,
      tokenExpiresAt: expiresAt,
      lastLoginAt: new Date(),
    },
    create: {
      discordId,
      username: username ?? 'unknown',
      globalName: globalName ?? null,
      avatar: avatar ?? null,
      accessTokenEnc: encryptToken(tokenResponse.access_token),
      refreshTokenEnc: tokenResponse.refresh_token ? encryptToken(tokenResponse.refresh_token) : null,
      tokenExpiresAt: expiresAt,
      lastLoginAt: new Date(),
    },
  });
}

/**
 * Return a valid access token for a dashboard user, refreshing it if expired.
 */
export async function getValidAccessToken(dashboardUser) {
  const now = Date.now();
  const expiresAt = dashboardUser.tokenExpiresAt ? new Date(dashboardUser.tokenExpiresAt).getTime() : 0;
  if (dashboardUser.accessTokenEnc && expiresAt > now + 60_000) {
    return decryptToken(dashboardUser.accessTokenEnc);
  }

  const refreshToken = decryptToken(dashboardUser.refreshTokenEnc);
  if (!refreshToken) return decryptToken(dashboardUser.accessTokenEnc);

  try {
    const body = new URLSearchParams({
      client_id: config.discord.clientId,
      client_secret: config.discord.clientSecret,
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
    });
    const res = await fetch(`${DISCORD_API}/oauth2/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });
    if (!res.ok) throw new Error(`refresh failed (${res.status})`);
    const data = await res.json();
    const newExpires = new Date(Date.now() + (data.expires_in ?? 604800) * 1000);
    await prisma.dashboardUser.update({
      where: { discordId: dashboardUser.discordId },
      data: {
        accessTokenEnc: encryptToken(data.access_token),
        refreshTokenEnc: data.refresh_token ? encryptToken(data.refresh_token) : dashboardUser.refreshTokenEnc,
        tokenExpiresAt: newExpires,
      },
    });
    return data.access_token;
  } catch (err) {
    log.warn('Token refresh failed', { error: err.message });
    return decryptToken(dashboardUser.accessTokenEnc);
  }
}

/** Guilds the user can manage (owner, ADMINISTRATOR or MANAGE_GUILD). */
export async function getManageableGuilds(discordId, accessToken) {
  const cached = guildCache.get(discordId);
  if (cached && cached.expiresAt > Date.now()) return cached.guilds;

  const raw = await fetchUserGuilds(accessToken);
  const MANAGE_GUILD = 0x20n;
  const ADMINISTRATOR = 0x8n;
  const guilds = raw
    .filter((g) => {
      if (g.owner) return true;
      try {
        const perms = BigInt(g.permissions);
        return (perms & MANAGE_GUILD) === MANAGE_GUILD || (perms & ADMINISTRATOR) === ADMINISTRATOR;
      } catch {
        return false;
      }
    })
    .map((g) => ({ id: g.id, name: g.name, icon: g.icon ?? null, owner: Boolean(g.owner) }));

  guildCache.set(discordId, { guilds, expiresAt: Date.now() + GUILD_CACHE_TTL_MS });
  return guilds;
}

export function invalidateGuildCache(discordId) {
  guildCache.delete(discordId);
}
