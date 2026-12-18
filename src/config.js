import 'dotenv/config';

function bool(value, fallback = false) {
  if (value === undefined || value === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(value).toLowerCase());
}

function int(value, fallback) {
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) ? n : fallback;
}

function list(value) {
  return String(value || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

const nodeEnv = process.env.NODE_ENV || 'development';
const dryRun = bool(process.env.DRY_RUN, false);

export const config = {
  nodeEnv,
  isProduction: nodeEnv === 'production',
  dryRun,

  discord: {
    token: process.env.DISCORD_TOKEN || '',
    clientId: process.env.DISCORD_CLIENT_ID || '',
    clientSecret: process.env.DISCORD_CLIENT_SECRET || '',
    devGuildId: process.env.DEV_GUILD_ID || '',
  },

  ownerIds: list(process.env.BOT_OWNER_IDS),

  databaseUrl: process.env.DATABASE_URL || '',

  api: {
    port: int(process.env.API_PORT, 3000),
    dashboardUrl: (process.env.DASHBOARD_URL || `http://localhost:${int(process.env.API_PORT, 3000)}`).replace(/\/$/, ''),
    sessionSecret: process.env.SESSION_SECRET || '',
    oauthRedirectUri: `${(process.env.DASHBOARD_URL || `http://localhost:${int(process.env.API_PORT, 3000)}`).replace(/\/$/, '')}/api/auth/callback`,
  },

  logLevel: process.env.LOG_LEVEL || 'info',
};

/**
 * Validate configuration. Called once at startup. In dry-run mode (tests/CI)
 * Discord credentials are optional, but everything else must be present.
 */
export function validateConfig({ requireDiscord = true } = {}) {
  const errors = [];

  if (!config.databaseUrl) errors.push('DATABASE_URL is required');

  if (requireDiscord && !config.dryRun) {
    if (!config.discord.token) errors.push('DISCORD_TOKEN is required');
    if (!config.discord.clientId) errors.push('DISCORD_CLIENT_ID is required');
    if (!config.discord.clientSecret) errors.push('DISCORD_CLIENT_SECRET is required');
  }

  if (!config.api.sessionSecret || config.api.sessionSecret.length < 32) {
    errors.push('SESSION_SECRET must be at least 32 characters long');
  }

  if (errors.length) {
    throw new Error(`Invalid configuration:\n - ${errors.join('\n - ')}`);
  }
  return true;
}
