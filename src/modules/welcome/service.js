import { EmbedBuilder } from 'discord.js';
import { getSettings, upsertUser, prisma } from '../../core/db.js';
import { logEvent } from '../../core/logging.js';
import { BRAND } from '../../core/embeds.js';
import { renderPlaceholders, truncate } from '../../core/utils.js';
import { createLogger } from '../../logger.js';

const log = createLogger('welcome');

function placeholderCtx(member) {
  return {
    mention: `<@${member.id}>`,
    userId: member.id,
    username: member.user?.username ?? member.username ?? 'member',
    tag: member.user?.tag ?? member.username ?? 'member',
    serverName: member.guild?.name ?? 'the server',
    memberCount: member.guild?.memberCount ?? 0,
  };
}

/**
 * Build the Discord message payload for a welcome/goodbye message from stored
 * configuration. Exported for previews and tests.
 */
export function buildMessagePayload({ message, embed, mentionMember, member }) {
  const ctx = placeholderCtx(member);
  const content = message ? renderPlaceholders(message, ctx) : '';
  const embeds = [];

  if (embed && typeof embed === 'object' && (embed.title || embed.description)) {
    const e = new EmbedBuilder();
    if (embed.title) e.setTitle(truncate(renderPlaceholders(embed.title, ctx), 256));
    if (embed.description) e.setDescription(truncate(renderPlaceholders(embed.description, ctx), 4096));
    let color = BRAND.color;
    if (typeof embed.color === 'string' && /^#?[0-9a-f]{6}$/i.test(embed.color)) {
      color = Number.parseInt(embed.color.replace('#', ''), 16);
    } else if (Number.isFinite(Number(embed.color))) {
      color = Number(embed.color);
    }
    e.setColor(color);
    if (embed.image) e.setImage(embed.image);
    if (embed.thumbnail) e.setThumbnail(embed.thumbnail);
    if (embed.footer) e.setFooter({ text: truncate(renderPlaceholders(embed.footer, ctx), 2048) });
    if (embed.author) e.setAuthor({ name: truncate(renderPlaceholders(embed.author, ctx), 256) });
    embeds.push(e);
  }

  const payload = { content: content || undefined, embeds };
  if (mentionMember && content.includes(`<@${member.id}>`)) {
    payload.allowedMentions = { users: [member.id], parse: [] };
  }
  return payload;
}

async function sendToChannel(guild, channelId, payload) {
  if (!channelId) return false;
  try {
    const channel = guild.channels.cache.get(channelId) ?? (await guild.channels.fetch(channelId).catch(() => null));
    if (!channel?.isTextBased?.()) return false;
    await channel.send(payload);
    return true;
  } catch (err) {
    log.warn('Failed to send welcome/goodbye message', { channelId, error: err.message });
    return false;
  }
}

/** Grant autoroles. When verification is enabled with an unverified role, defer autoroles. */
export async function applyJoinRoles(member, settings) {
  const cfg = await prisma.welcomeConfiguration.findUnique({ where: { guildId: member.guild.id } });
  const autoroleIds = cfg?.autoroleIds ?? [];

  if (settings.verifyEnabled) {
    if (settings.unverifiedRoleId) {
      const role = member.guild.roles.cache.get(settings.unverifiedRoleId);
      if (role) await member.roles.add(role, 'Verification pending').catch(() => {});
      return { deferred: true, added: settings.unverifiedRoleId ? [settings.unverifiedRoleId] : [] };
    }
  }

  const added = [];
  for (const roleId of autoroleIds) {
    const role = member.guild.roles.cache.get(roleId);
    if (!role || role.managed || role.id === member.guild.id) continue;
    if (role.position >= member.guild.members.me.roles.highest.position) continue;
    try {
      await member.roles.add(role, 'Autorole');
      added.push(roleId);
    } catch (err) {
      log.debug('Autorole failed', { roleId, error: err.message });
    }
  }
  return { deferred: false, added };
}

export async function handleGuildMemberAdd(member, settings) {
  const guild = member.guild;
  const cfg = await prisma.welcomeConfiguration.findUnique({ where: { guildId: guild.id } });

  // Welcome message
  if (settings.modules?.welcome && cfg?.welcomeEnabled && cfg.welcomeChannelId) {
    const payload = buildMessagePayload({
      message: cfg.welcomeMessage,
      embed: cfg.welcomeEmbed,
      mentionMember: cfg.mentionMember,
      member,
    });
    await sendToChannel(guild, cfg.welcomeChannelId, payload);
  }

  // Welcome DM
  if (settings.modules?.welcome && cfg?.dmEnabled && cfg.dmMessage) {
    try {
      await member.send(renderPlaceholders(cfg.dmMessage, placeholderCtx(member)));
    } catch {
      /* DMs closed */
    }
  }

  // Autoroles / verification gate
  if (settings.modules?.welcome || settings.modules?.verification) {
    await applyJoinRoles(member, settings);
  }

  await logEvent(guild, 'member_join', {
    title: 'Member Joined',
    description: `**${member.user.tag}** joined the server.`,
    color: BRAND.success,
    targetId: member.id,
    fields: [
      { name: 'Account created', value: `<t:${Math.floor(member.user.createdTimestamp / 1000)}:R>`, inline: true },
      { name: 'Members now', value: String(guild.memberCount), inline: true },
    ],
  });
}

export async function handleGuildMemberRemove(member, settings) {
  const guild = member.guild;
  const cfg = await prisma.welcomeConfiguration.findUnique({ where: { guildId: guild.id } });

  if (settings.modules?.welcome && cfg?.goodbyeEnabled && cfg.goodbyeChannelId) {
    const payload = buildMessagePayload({
      message: cfg.goodbyeMessage,
      embed: cfg.goodbyeEmbed,
      mentionMember: false,
      member,
    });
    await sendToChannel(guild, cfg.goodbyeChannelId, payload);
  }

  await logEvent(guild, 'member_leave', {
    title: 'Member Left',
    description: `**${member.user?.tag ?? member.id}** left the server.`,
    color: BRAND.neutral,
    targetId: member.id,
    fields: [{ name: 'Members now', value: String(guild.memberCount), inline: true }],
  });
}

/**
 * Complete verification for a member. Returns { ok, reason }.
 */
export async function verifyMember(member, settings, { method = 'button', verifiedBy = null } = {}) {
  if (!settings.verifyEnabled) return { ok: false, reason: 'Verification is not enabled on this server.' };

  const existing = await prisma.verification.findUnique({
    where: { guildId_userId: { guildId: member.guild.id, userId: member.id } },
  });
  if (existing) return { ok: false, reason: 'You are already verified.' };

  await upsertUser(member.user);

  if (settings.unverifiedRoleId) {
    const unverified = member.guild.roles.cache.get(settings.unverifiedRoleId);
    if (unverified) await member.roles.remove(unverified, 'Verification complete').catch(() => {});
  }
  if (settings.verifyRoleId) {
    const role = member.guild.roles.cache.get(settings.verifyRoleId);
    if (role) await member.roles.add(role, 'Verification complete').catch(() => {});
  }

  // Grant deferred autoroles now that the member is verified
  const cfg = await prisma.welcomeConfiguration.findUnique({ where: { guildId: member.guild.id } });
  for (const roleId of cfg?.autoroleIds ?? []) {
    if (roleId === settings.verifyRoleId) continue;
    const role = member.guild.roles.cache.get(roleId);
    if (!role || role.managed || role.id === member.guild.id) continue;
    if (role.position >= member.guild.members.me.roles.highest.position) continue;
    await member.roles.add(role, 'Autorole (verified)').catch(() => {});
  }

  await prisma.verification.create({
    data: { guildId: member.guild.id, userId: member.id, method, verifiedBy },
  });

  await logEvent(member.guild, 'verification', {
    title: 'Member Verified',
    description: `**${member.user.tag}** completed verification.`,
    color: BRAND.success,
    targetId: member.id,
    data: { method, verifiedBy },
  });

  return { ok: true };
}
