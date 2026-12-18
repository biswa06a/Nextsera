import { ChannelType, PermissionFlagsBits } from 'discord.js';
import { getSettings, updateSettings, createCase } from '../../core/db.js';
import { logEvent } from '../../core/logging.js';
import { BRAND } from '../../core/embeds.js';
import { createLogger } from '../../logger.js';

const log = createLogger('lockdown');

/**
 * Lock down the guild: deny @everyone SendMessages in every text channel where
 * they currently can send. Stores the affected channel ids so it can be undone.
 */
export async function lockdownGuild(guild, { reason = 'Emergency lockdown', actor = null } = {}) {
  const settings = await getSettings(guild.id, { fresh: true });
  if (settings.lockdown) return { alreadyLocked: true, changed: [] };

  const changed = [];
  const channels = guild.channels.cache.filter(
    (c) => c.isTextBased() && c.type !== ChannelType.GuildVoice && c.type !== ChannelType.GuildStageVoice,
  );
  for (const channel of channels.values()) {
    const perms = channel.permissionsFor(guild.roles.everyone);
    if (!perms?.has(PermissionFlagsBits.SendMessages)) continue;
    try {
      await channel.permissionOverwrites.edit(guild.roles.everyone, { SendMessages: false }, { reason: `Lockdown: ${reason}` });
      changed.push(channel.id);
    } catch (err) {
      log.debug('Could not lock channel', { channelId: channel.id, error: err.message });
    }
  }

  await updateSettings(guild.id, { lockdown: true, lockdownStartedAt: new Date(), lockdownChannels: changed });
  const modCase = await createCase({
    guildId: guild.id,
    type: 'lockdown',
    targetId: guild.id,
    targetTag: guild.name,
    moderatorId: actor?.id ?? 'system',
    moderatorTag: actor?.tag ?? 'AutoMod',
    reason,
    metadata: { channels: changed.length },
  });
  await logEvent(guild, 'moderation', {
    title: '🚨 Server Lockdown Enabled',
    description: `**${changed.length}** channel(s) were locked${actor ? ` by <@${actor.id}>` : ' automatically'}.`,
    color: BRAND.danger,
    actorId: actor?.id ?? null,
    data: { reason, channels: changed.length },
  });
  return { alreadyLocked: false, changed, caseNumber: modCase.caseNumber };
}

/** Lift an active lockdown, restoring the channels that were changed. */
export async function liftLockdown(guild, { reason = 'Lockdown lifted', actor = null } = {}) {
  const settings = await getSettings(guild.id, { fresh: true });
  if (!settings.lockdown) return { notLocked: true, restored: 0 };

  const channelIds = Array.isArray(settings.lockdownChannels) ? settings.lockdownChannels : [];
  let restored = 0;
  for (const id of channelIds) {
    const channel = guild.channels.cache.get(id) ?? (await guild.channels.fetch(id).catch(() => null));
    if (!channel?.permissionOverwrites) continue;
    try {
      await channel.permissionOverwrites.edit(guild.roles.everyone, { SendMessages: null }, { reason: `Lockdown lifted: ${reason}` });
      restored += 1;
    } catch (err) {
      log.debug('Could not restore channel', { channelId: id, error: err.message });
    }
  }

  await updateSettings(guild.id, { lockdown: false, lockdownStartedAt: null, lockdownChannels: [] });
  await createCase({
    guildId: guild.id,
    type: 'lockdown',
    targetId: guild.id,
    targetTag: guild.name,
    moderatorId: actor?.id ?? 'system',
    moderatorTag: actor?.tag ?? 'AutoMod',
    reason: `Lockdown lifted: ${reason}`,
    metadata: { restored },
  });
  await logEvent(guild, 'moderation', {
    title: '✅ Server Lockdown Lifted',
    description: `**${restored}** channel(s) were restored${actor ? ` by <@${actor.id}>` : ''}.`,
    color: BRAND.success,
    actorId: actor?.id ?? null,
    data: { reason, restored },
  });
  return { notLocked: false, restored };
}
