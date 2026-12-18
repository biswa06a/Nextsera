import { prisma } from './db.js';
import { logEvent } from './logging.js';
import { processExpiredGiveaways } from '../modules/giveaways/service.js';
import { createLogger } from '../logger.js';

const log = createLogger('scheduler');

const DEFAULT_INTERVAL_MS = 15_000;
const state = {
  running: false,
  timer: null,
  lastTickAt: null,
  lastDurationMs: null,
  ticks: 0,
};

/** Fetch a guild with a cache fallback. */
async function resolveGuild(client, guildId) {
  return client.guilds.cache.get(guildId) ?? (await client.guilds.fetch(guildId).catch(() => null));
}

async function processPunishment(client, punishment) {
  const guild = await resolveGuild(client, punishment.guildId);
  if (!guild) return;

  if (punishment.type === 'timeout') {
    const member = await guild.members.fetch(punishment.userId).catch(() => null);
    if (member?.isCommunicationDisabled?.()) {
      await member.timeout(null, 'Temporary timeout expired').catch(() => {});
    }
    await logEvent(guild, 'moderation', {
      title: 'Timeout Expired',
      description: `Temporary timeout for <@${punishment.userId}> has expired.`,
      color: 0x22c55e,
      targetId: punishment.userId,
      data: { caseId: punishment.caseId ?? null },
    });
    return;
  }

  if (punishment.type === 'ban') {
    const banned = await guild.bans.fetch(punishment.userId).catch(() => null);
    if (banned) {
      await guild.bans.remove(punishment.userId, 'Temporary ban expired').catch(() => {});
      await logEvent(guild, 'unban', {
        title: 'Temporary Ban Expired',
        description: `Temporary ban for <@${punishment.userId}> has expired and was lifted.`,
        color: 0x22c55e,
        targetId: punishment.userId,
        data: { caseId: punishment.caseId ?? null },
      });
    }
    return;
  }

  if (punishment.type === 'role') {
    const member = await guild.members.fetch(punishment.userId).catch(() => null);
    const roleId = punishment.targetId;
    if (member && roleId && member.roles.cache.has(roleId)) {
      await member.roles.remove(roleId, 'Temporary role expired').catch(() => {});
      await logEvent(guild, 'role_change', {
        title: 'Temporary Role Expired',
        description: `Temporary role <@&${roleId}> removed from <@${punishment.userId}>.`,
        color: 0x64748b,
        targetId: punishment.userId,
        data: { roleId },
      });
    }
  }
}

/** Process all due temporary punishments. */
export async function processDuePunishments(client) {
  const due = await prisma.temporaryPunishment.findMany({
    where: { processed: false, expiresAt: { lte: new Date() } },
    orderBy: { expiresAt: 'asc' },
    take: 50,
  });

  for (const punishment of due) {
    try {
      await processPunishment(client, punishment);
    } catch (err) {
      log.error('Failed to process punishment', {
        punishmentId: punishment.id,
        type: punishment.type,
        error: err.stack || err.message,
      });
    }
    // Mark processed regardless so a permanently failing row cannot loop forever.
    await prisma.temporaryPunishment
      .update({ where: { id: punishment.id }, data: { processed: true, processedAt: new Date() } })
      .catch((err) => log.warn('Could not mark punishment processed', { id: punishment.id, error: err.message }));
  }
  return due.length;
}

/** Run one full scheduler pass. */
export async function runSchedulerTick(client) {
  const startedAt = Date.now();
  let punishments = 0;
  let giveaways = 0;

  try {
    punishments = await processDuePunishments(client);
  } catch (err) {
    log.error('Punishment processing failed', { error: err.stack || err.message });
  }

  try {
    giveaways = await processExpiredGiveaways(client);
  } catch (err) {
    log.error('Giveaway processing failed', { error: err.stack || err.message });
  }

  state.lastTickAt = Date.now();
  state.lastDurationMs = Date.now() - startedAt;
  state.ticks += 1;

  if (punishments || giveaways) {
    log.info('Scheduler tick processed work', { punishments, giveaways, durationMs: state.lastDurationMs });
  }
  return { punishments, giveaways, durationMs: state.lastDurationMs };
}

/** Start the periodic scheduler. */
export function startScheduler(client, { intervalMs = DEFAULT_INTERVAL_MS } = {}) {
  if (state.running) return state;

  state.running = true;
  state.timer = setInterval(() => {
    runSchedulerTick(client).catch((err) => log.error('Scheduler tick failed', { error: err.stack || err.message }));
  }, intervalMs);
  if (typeof state.timer.unref === 'function') state.timer.unref();

  client.runSchedulerTick = () => runSchedulerTick(client);
  client.schedulerStatus = () => ({ running: state.running, lastTickAt: state.lastTickAt, ticks: state.ticks });

  // Immediate first pass (catches anything that expired while offline).
  runSchedulerTick(client).catch((err) => log.error('Initial scheduler tick failed', { error: err.stack || err.message }));

  log.info('Scheduler started', { intervalMs });
  return state;
}

export function stopScheduler() {
  if (state.timer) clearInterval(state.timer);
  state.timer = null;
  state.running = false;
  log.info('Scheduler stopped');
}

export function schedulerStatus() {
  return { running: state.running, lastTickAt: state.lastTickAt, ticks: state.ticks };
}
