import { PrismaClient } from '@prisma/client';
import { createLogger } from '../logger.js';
import { normalizeAutomod } from '../modules/automod/config.js';

const log = createLogger('db');

export const prisma = new PrismaClient({
  log: process.env.PRISMA_LOG === 'true' ? ['query', 'warn', 'error'] : ['warn', 'error'],
});

const DEFAULT_MODULES = {
  moderation: true,
  automod: true,
  welcome: true,
  verification: true,
  roles: true,
  channels: true,
  giveaways: true,
  tickets: true,
  logging: true,
  utility: true,
};

const settingsCache = new Map();
const CACHE_TTL_MS = 30_000;

function normalizeSettings(row) {
  const modules = { ...DEFAULT_MODULES, ...(row.modules && typeof row.modules === 'object' ? row.modules : {}) };
  const logChannels = row.logChannels && typeof row.logChannels === 'object' ? row.logChannels : {};
  const warningThresholds = Array.isArray(row.warningThresholds) ? row.warningThresholds : [];
  return {
    ...row,
    modules,
    logChannels,
    warningThresholds,
    automod: normalizeAutomod(row.automod),
  };
}

/**
 * Fetch guild settings, creating defaults on first access. Results are cached
 * for 30 seconds; every write through updateSettings() invalidates the cache.
 */
export async function getSettings(guildId, { fresh = false } = {}) {
  if (!fresh) {
    const cached = settingsCache.get(guildId);
    if (cached && cached.expires > Date.now()) return cached.value;
  }

  await prisma.guild.upsert({
    where: { id: guildId },
    update: {},
    create: { id: guildId },
  });

  let row = await prisma.guildSettings.findUnique({ where: { guildId } });
  if (!row) {
    try {
      row = await prisma.guildSettings.create({ data: { guildId } });
    } catch (err) {
      // Race with another create — read it back
      if (err?.code === 'P2002') row = await prisma.guildSettings.findUnique({ where: { guildId } });
      else throw err;
    }
  }

  const value = normalizeSettings(row);
  settingsCache.set(guildId, { value, expires: Date.now() + CACHE_TTL_MS });
  return value;
}

export function invalidateSettings(guildId) {
  settingsCache.delete(guildId);
}

export async function updateSettings(guildId, data) {
  await getSettings(guildId); // ensure row exists
  const row = await prisma.guildSettings.update({ where: { guildId }, data });
  invalidateSettings(guildId);
  return normalizeSettings(row);
}

export async function ensureGuild(guild) {
  if (!guild?.id) return null;
  try {
    return await prisma.guild.upsert({
      where: { id: guild.id },
      update: {
        name: guild.name ?? undefined,
        icon: guild.icon ?? undefined,
        ownerId: guild.ownerId ?? undefined,
        memberCount: guild.memberCount ?? undefined,
      },
      create: {
        id: guild.id,
        name: guild.name ?? null,
        icon: guild.icon ?? null,
        ownerId: guild.ownerId ?? null,
        memberCount: guild.memberCount ?? 0,
      },
    });
  } catch (err) {
    log.warn('ensureGuild failed', { guildId: guild.id, error: err.message });
    return null;
  }
}

export async function upsertUser(user) {
  if (!user?.id) return null;
  try {
    return await prisma.user.upsert({
      where: { id: user.id },
      update: {
        username: user.username ?? 'unknown',
        globalName: user.globalName ?? null,
        avatar: user.avatar ?? null,
        bot: Boolean(user.bot),
      },
      create: {
        id: user.id,
        username: user.username ?? 'unknown',
        globalName: user.globalName ?? null,
        avatar: user.avatar ?? null,
        bot: Boolean(user.bot),
      },
    });
  } catch (err) {
    log.warn('upsertUser failed', { userId: user.id, error: err.message });
    return null;
  }
}

/**
 * Allocate the next per-guild case number and create a moderation case.
 * Retries on unique-constraint collisions (concurrent moderators).
 */
export async function createCase({
  guildId,
  type,
  targetId,
  targetTag = null,
  moderatorId,
  moderatorTag = null,
  reason = null,
  durationSeconds = null,
  expiresAt = null,
  metadata = {},
}) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      const last = await prisma.moderationCase.findFirst({
        where: { guildId },
        orderBy: { caseNumber: 'desc' },
        select: { caseNumber: true },
      });
      const caseNumber = (last?.caseNumber ?? 0) + 1;
      return await prisma.moderationCase.create({
        data: {
          guildId,
          caseNumber,
          type,
          targetId,
          targetTag,
          moderatorId,
          moderatorTag,
          reason,
          durationSeconds,
          expiresAt,
          metadata,
        },
      });
    } catch (err) {
      if (err?.code === 'P2002') continue; // case number collision, retry
      throw err;
    }
  }
  throw new Error('Could not allocate a moderation case number after 5 attempts');
}

export async function nextTicketNumber(guildId) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      const last = await prisma.ticket.findFirst({
        where: { guildId },
        orderBy: { ticketNumber: 'desc' },
        select: { ticketNumber: true },
      });
      return (last?.ticketNumber ?? 0) + 1;
    } catch (err) {
      if (err?.code === 'P2002') continue;
      throw err;
    }
  }
  throw new Error('Could not allocate a ticket number');
}

export async function disconnectDb() {
  await prisma.$disconnect();
}
