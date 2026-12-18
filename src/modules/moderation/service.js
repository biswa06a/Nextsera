import { PermissionFlagsBits } from 'discord.js';
import { prisma, createCase, getSettings, upsertUser } from '../../core/db.js';
import { logEvent, logModeration } from '../../core/logging.js';
import { formatDuration, truncate } from '../../core/utils.js';
import { BRAND } from '../../core/embeds.js';
import { createLogger } from '../../logger.js';

const log = createLogger('moderation');

/** DM a user, ignoring failures (closed DMs, no shared guild, etc.). */
export async function dmUser(user, content) {
  if (!user) return false;
  try {
    const target = typeof user.send === 'function' ? user : await user.createDM?.();
    if (!target) return false;
    await target.send(content);
    return true;
  } catch {
    return false;
  }
}

export async function getActiveWarnings(guildId, userId) {
  return prisma.warning.findMany({
    where: { guildId, userId, active: true },
    orderBy: { createdAt: 'desc' },
  });
}

/**
 * Create a warning, a moderation case, and evaluate escalation thresholds.
 * Returns { warning, modCase, activeCount, escalation }.
 */
export async function applyWarning({ guild, targetUser, targetMember = null, moderator, reason, source = 'manual', settings = null }) {
  const cfg = settings ?? (await getSettings(guild.id));
  await upsertUser(targetUser);

  const warning = await prisma.warning.create({
    data: {
      guildId: guild.id,
      userId: targetUser.id,
      moderatorId: moderator?.id ?? 'system',
      moderatorTag: moderator?.tag ?? moderator?.username ?? 'System',
      reason: truncate(reason || 'No reason provided', 500),
    },
  });

  const modCase = await createCase({
    guildId: guild.id,
    type: 'warn',
    targetId: targetUser.id,
    targetTag: targetUser.tag ?? targetUser.username ?? null,
    moderatorId: moderator?.id ?? 'system',
    moderatorTag: moderator?.tag ?? moderator?.username ?? 'System',
    reason: reason || 'No reason provided',
    metadata: { source, warningId: warning.id },
  });

  await prisma.warning.update({ where: { id: warning.id }, data: { caseId: modCase.id } });

  const activeCount = await prisma.warning.count({
    where: { guildId: guild.id, userId: targetUser.id, active: true },
  });

  let escalation = null;
  const thresholds = [...(cfg.warningThresholds || [])].sort((a, b) => a.count - b.count);
  const hit = thresholds.find((t) => Number(t.count) === activeCount);
  if (hit) {
    escalation = await applyEscalation({ guild, targetUser, targetMember, moderator, threshold: hit, settings: cfg, activeCount });
  }

  return { warning, modCase, activeCount, escalation };
}

async function applyEscalation({ guild, targetUser, targetMember, moderator, threshold, settings, activeCount }) {
  const action = threshold.action;
  const durationSeconds = Number(threshold.durationSeconds) || 0;
  const reason = `Warning threshold reached (${activeCount} warnings)`;

  try {
    const member = targetMember ?? (await guild.members.fetch(targetUser.id).catch(() => null));

    if (action === 'timeout' && member) {
      const seconds = Math.min(Math.max(durationSeconds || 600, 60), 28 * 24 * 3600);
      await member.timeout(seconds * 1000, reason);
      const expiresAt = new Date(Date.now() + seconds * 1000);
      const modCase = await createCase({
        guildId: guild.id,
        type: 'timeout',
        targetId: targetUser.id,
        targetTag: targetUser.tag ?? null,
        moderatorId: moderator?.id ?? 'system',
        moderatorTag: moderator?.tag ?? 'AutoMod',
        reason,
        durationSeconds: seconds,
        expiresAt,
        metadata: { source: 'warning_threshold', threshold: threshold.count },
      });
      await prisma.temporaryPunishment.create({
        data: { guildId: guild.id, userId: targetUser.id, type: 'timeout', caseId: modCase.id, reason, expiresAt },
      });
      await dmUser(targetUser, `You have been timed out in **${guild.name}** for ${formatDuration(seconds)}. Reason: ${reason}`);
      await logModeration(guild, {
        action: 'Timeout (threshold)',
        moderator,
        target: targetUser,
        reason,
        caseNumber: modCase.caseNumber,
        duration: formatDuration(seconds),
      });
      return { action: 'timeout', durationSeconds: seconds, caseNumber: modCase.caseNumber };
    }

    if (action === 'kick' && member) {
      await member.kick(reason);
      const modCase = await createCase({
        guildId: guild.id,
        type: 'kick',
        targetId: targetUser.id,
        targetTag: targetUser.tag ?? null,
        moderatorId: moderator?.id ?? 'system',
        moderatorTag: moderator?.tag ?? 'AutoMod',
        reason,
        metadata: { source: 'warning_threshold', threshold: threshold.count },
      });
      await logModeration(guild, { action: 'Kick (threshold)', moderator, target: targetUser, reason, caseNumber: modCase.caseNumber });
      return { action: 'kick', caseNumber: modCase.caseNumber };
    }

    if (action === 'ban' && member) {
      await member.ban({ reason, deleteMessageSeconds: 0 });
      const modCase = await createCase({
        guildId: guild.id,
        type: 'ban',
        targetId: targetUser.id,
        targetTag: targetUser.tag ?? null,
        moderatorId: moderator?.id ?? 'system',
        moderatorTag: moderator?.tag ?? 'AutoMod',
        reason,
        metadata: { source: 'warning_threshold', threshold: threshold.count },
      });
      await logModeration(guild, { action: 'Ban (threshold)', moderator, target: targetUser, reason, caseNumber: modCase.caseNumber });
      return { action: 'ban', caseNumber: modCase.caseNumber };
    }

    // notify / fallback
    await logEvent(guild, 'moderation', {
      title: 'Warning threshold reached',
      description: `**${targetUser.tag ?? targetUser.id}** reached ${activeCount} warnings. Configured action: \`${action}\`.`,
      color: BRAND.warning,
      targetId: targetUser.id,
      data: { threshold, activeCount },
    });
    return { action: 'notify' };
  } catch (err) {
    log.warn('Escalation failed', { action, error: err.message });
    return { action, error: err.message };
  }
}

/**
 * Clear all active warnings for a user. Returns the number cleared.
 */
export async function clearWarnings({ guild, userId, moderator }) {
  const result = await prisma.warning.updateMany({
    where: { guildId: guild.id, userId, active: true },
    data: { active: false, clearedAt: new Date(), clearedBy: moderator?.id ?? 'system' },
  });
  return result.count;
}

/** Mark open timeout/ban cases inactive when they expire. */
export async function closeCase(caseId, reason = 'expired') {
  try {
    await prisma.moderationCase.update({
      where: { id: caseId },
      data: { active: false, metadata: { expired: true, closedReason: reason } },
    });
  } catch (err) {
    log.debug('closeCase failed', { caseId, error: err.message });
  }
}

export const MOD_PERMISSIONS = {
  ban: PermissionFlagsBits.BanMembers,
  unban: PermissionFlagsBits.BanMembers,
  kick: PermissionFlagsBits.KickMembers,
  timeout: PermissionFlagsBits.ModerateMembers,
  untimeout: PermissionFlagsBits.ModerateMembers,
  warn: PermissionFlagsBits.ModerateMembers,
  warnings: PermissionFlagsBits.ModerateMembers,
  clearwarnings: PermissionFlagsBits.ModerateMembers,
  purge: PermissionFlagsBits.ManageMessages,
  slowmode: PermissionFlagsBits.ManageChannels,
  lock: PermissionFlagsBits.ManageChannels,
  unlock: PermissionFlagsBits.ManageChannels,
  modlogs: PermissionFlagsBits.ModerateMembers,
  lockdown: PermissionFlagsBits.Administrator,
};
