import { brandEmbed, BRAND } from './embeds.js';
import { getSettings, prisma } from './db.js';
import { createLogger } from '../logger.js';
import { truncate } from './utils.js';

const log = createLogger('logging');

export const LOG_TYPES = [
  'member_join',
  'member_leave',
  'message_edit',
  'message_delete',
  'ban',
  'unban',
  'kick',
  'timeout',
  'role_change',
  'channel_create',
  'channel_delete',
  'permission_change',
  'giveaway',
  'ticket',
  'verification',
  'moderation',
  'automod',
];

const TYPE_META = {
  member_join: { color: BRAND.success, label: 'Member Joined' },
  member_leave: { color: BRAND.neutral, label: 'Member Left' },
  message_edit: { color: BRAND.accent, label: 'Message Edited' },
  message_delete: { color: BRAND.warning, label: 'Message Deleted' },
  ban: { color: BRAND.danger, label: 'Member Banned' },
  unban: { color: BRAND.success, label: 'Member Unbanned' },
  kick: { color: BRAND.warning, label: 'Member Kicked' },
  timeout: { color: BRAND.warning, label: 'Member Timed Out' },
  role_change: { color: BRAND.accent, label: 'Role Change' },
  channel_create: { color: BRAND.success, label: 'Channel Created' },
  channel_delete: { color: BRAND.danger, label: 'Channel Deleted' },
  permission_change: { color: BRAND.warning, label: 'Permissions Changed' },
  giveaway: { color: BRAND.color, label: 'Giveaway' },
  ticket: { color: BRAND.accent, label: 'Ticket' },
  verification: { color: BRAND.success, label: 'Verification' },
  moderation: { color: BRAND.warning, label: 'Moderation' },
  automod: { color: BRAND.warning, label: 'AutoMod' },
};

/**
 * Record a log event in the database and, when a log channel is configured,
 * mirror it to Discord. Never throws — logging must not break features.
 */
export async function logEvent(guild, type, payload = {}) {
  if (!guild?.id) return null;
  const {
    title,
    description,
    fields = [],
    color,
    actorId = null,
    targetId = null,
    channelId = null,
    messageId = null,
    data = {},
    persist = true,
  } = payload;

  const meta = TYPE_META[type] ?? { color: BRAND.neutral, label: type };

  if (persist) {
    try {
      await prisma.logEvent.create({
        data: {
          guildId: guild.id,
          type,
          actorId,
          targetId,
          channelId,
          messageId,
          summary: truncate(description || title || meta.label, 500),
          data,
        },
      });
    } catch (err) {
      log.warn('Failed to persist log event', { type, error: err.message });
    }
  }

  try {
    const settings = await getSettings(guild.id);
    if (settings.modules?.logging === false) return null;
    const targetChannelId = settings.logChannels?.[type] || settings.logChannels?.default || null;
    if (!targetChannelId) return null;

    const channel =
      guild.channels.cache.get(targetChannelId) ??
      (await guild.channels.fetch(targetChannelId).catch(() => null));
    if (!channel?.isTextBased?.()) return null;

    const embed = brandEmbed({
      title: title || meta.label,
      description: description ? truncate(description, 4000) : undefined,
      color: color ?? meta.color,
      fields: fields.slice(0, 25).map((f) => ({
        name: truncate(f.name, 256),
        value: truncate(f.value || '—', 1024),
        inline: Boolean(f.inline),
      })),
      footer: `NEXT'S ERA • ${meta.label}`,
    });
    await channel.send({ embeds: [embed] });
  } catch (err) {
    log.debug('Failed to mirror log to Discord', { type, error: err.message });
  }
  return null;
}

/** Convenience wrapper for moderation actions (persists a LogEvent of type `moderation`). */
export async function logModeration(guild, { action, moderator, target, reason, caseNumber, duration, extraFields = [] }) {
  return logEvent(guild, 'moderation', {
    title: `Moderation • ${action}`,
    color: ['Ban', 'Kick'].includes(action) ? BRAND.danger : BRAND.warning,
    actorId: moderator?.id ?? null,
    targetId: target?.id ?? null,
    description: reason ? `**Reason:** ${reason}` : 'No reason provided.',
    fields: [
      { name: 'Moderator', value: moderator ? `<@${moderator.id}>` : 'Unknown', inline: true },
      { name: 'Target', value: target ? `<@${target.id}>` : 'Unknown', inline: true },
      ...(caseNumber ? [{ name: 'Case', value: `#${caseNumber}`, inline: true }] : []),
      ...(duration ? [{ name: 'Duration', value: duration, inline: true }] : []),
      ...extraFields,
    ],
    data: { action, caseNumber: caseNumber ?? null, reason: reason ?? null },
  });
}
