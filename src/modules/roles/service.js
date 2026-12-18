import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
  EmbedBuilder,
} from 'discord.js';
import { prisma, getSettings } from '../../core/db.js';
import { BRAND } from '../../core/embeds.js';
import { canManageRole } from '../../core/permissions.js';
import { normalizeEmoji, truncate } from '../../core/utils.js';
import { createLogger } from '../../logger.js';

const log = createLogger('roles');

const configCache = new Map(); // messageId -> { config, expires }

export function invalidateRoleConfigCache(messageId) {
  if (messageId) configCache.delete(messageId);
  else configCache.clear();
}

export async function getRoleConfigByMessage(messageId) {
  const cached = configCache.get(messageId);
  if (cached && cached.expires > Date.now()) return cached.config;
  const config = await prisma.roleConfiguration.findFirst({ where: { messageId, active: true } });
  if (config) configCache.set(messageId, { config, expires: Date.now() + 60_000 });
  return config;
}

export async function getRoleConfigById(id) {
  return prisma.roleConfiguration.findUnique({ where: { id } });
}

/** Build the embed + components for a role panel. */
export function buildRolePanelPayload(config) {
  const embed = new EmbedBuilder()
    .setColor(BRAND.color)
    .setTitle(config.name || 'Role Menu')
    .setDescription(config.description || 'Choose your roles below.')
    .setFooter({ text: "NEXT'S ERA • Role Menu" });
  const options = Array.isArray(config.options) ? config.options : [];
  if (config.type === 'menu') {
    embed.addFields(options.map((o) => ({ name: o.label || 'Role', value: o.description || `<@&${o.roleId}>`, inline: false })));
  } else {
    embed.setDescription(
      `${config.description || 'Choose your roles below.'}\n\n${options
        .map((o) => `${o.emoji ? `${o.emoji} ` : ''}<@&${o.roleId}>${o.label ? ` — ${o.label}` : ''}`)
        .join('\n')}`,
    );
  }

  const components = [];
  if (config.type === 'button') {
    const row = new ActionRowBuilder();
    for (const o of options.slice(0, 5)) {
      const btn = new ButtonBuilder()
        .setCustomId(`role:button:${config.id}:${o.roleId}`)
        .setLabel(truncate(o.label || 'Role', 80))
        .setStyle(ButtonStyle.Primary);
      if (o.emoji) btn.setEmoji(o.emoji);
      row.addComponents(btn);
    }
    components.push(row);
  } else if (config.type === 'menu') {
    const menu = new StringSelectMenuBuilder()
      .setCustomId(`role:select:${config.id}`)
      .setPlaceholder('Select your roles')
      .setMinValues(0)
      .setMaxValues(Math.min(options.length || 1, config.maxRoles > 0 ? config.maxRoles : 25));
    for (const o of options.slice(0, 25)) {
      const opt = new StringSelectMenuOptionBuilder().setLabel(truncate(o.label || 'Role', 100)).setValue(o.roleId);
      if (o.description) opt.setDescription(truncate(o.description, 100));
      if (o.emoji) opt.setEmoji(o.emoji);
      menu.addOptions(opt);
    }
    components.push(new ActionRowBuilder().addComponents(menu));
  }
  return { embeds: [embed], components };
}

/**
 * Send a role panel message and persist its configuration.
 */
export async function createRolePanel({
  guild,
  channel,
  type,
  name,
  description,
  options,
  requiredRoleId = null,
  maxRoles = 0,
  temporarySeconds = null,
  createdBy = null,
  existingMessageId = null,
}) {
  const config = await prisma.roleConfiguration.create({
    data: {
      guildId: guild.id,
      name: name || 'Role Menu',
      type,
      channelId: channel.id,
      options,
      requiredRoleId,
      maxRoles,
      temporarySeconds,
      createdBy,
    },
  });

  let message;
  if (existingMessageId) {
    message = await channel.messages.fetch(existingMessageId).catch(() => null);
    if (!message) {
      await prisma.roleConfiguration.delete({ where: { id: config.id } });
      throw new Error('Could not find that message in the channel.');
    }
  } else {
    message = await channel.send(buildRolePanelPayload(config));
  }

  const updated = await prisma.roleConfiguration.update({
    where: { id: config.id },
    data: { messageId: message.id },
  });

  if (type === 'reaction') {
    for (const option of options) {
      try {
        await message.react(option.emoji);
      } catch (err) {
        log.warn('Failed to add reaction', { emoji: option.emoji, error: err.message });
      }
    }
  }

  invalidateRoleConfigCache(message.id);
  return { config: updated, message };
}

/**
 * Validate a role assignment from a self-assignable panel.
 * Returns { ok, reason }.
 */
export async function validatePanelRole(member, config, roleId, settings) {
  const options = Array.isArray(config.options) ? config.options : [];
  if (!options.some((o) => o.roleId === roleId)) return { ok: false, reason: 'That role is not part of this menu.' };

  if (config.requiredRoleId && !member.roles.cache.has(config.requiredRoleId)) {
    return { ok: false, reason: 'You do not have the required role to use this menu.' };
  }

  const role = member.guild.roles.cache.get(roleId);
  if (!role) return { ok: false, reason: 'That role no longer exists.' };
  const check = canManageRole({ member: member.guild.members.me, role, botMember: member.guild.members.me, settings });
  if (!check.ok) return { ok: false, reason: check.reason };
  return { ok: true, role };
}

/** Toggle a single role from a panel. Returns { ok, added, reason }. */
export async function togglePanelRole(member, config, roleId, settings) {
  const validation = await validatePanelRole(member, config, roleId, settings);
  if (!validation.ok) return { ok: false, reason: validation.reason };
  const role = validation.role;

  const has = member.roles.cache.has(roleId);
  if (has) {
    await member.roles.remove(role, 'Role panel');
    return { ok: true, added: false, role };
  }

  if (config.maxRoles > 0) {
    const owned = (config.options || []).filter((o) => member.roles.cache.has(o.roleId)).length;
    if (owned >= config.maxRoles) {
      return { ok: false, reason: `You can only hold ${config.maxRoles} role(s) from this menu.` };
    }
  }

  await member.roles.add(role, 'Role panel');
  if (config.temporarySeconds) {
    const expiresAt = new Date(Date.now() + config.temporarySeconds * 1000);
    await prisma.temporaryPunishment.create({
      data: { guildId: member.guild.id, userId: member.id, type: 'role', targetId: roleId, expiresAt, reason: `Temporary role from ${config.name}` },
    });
  }
  return { ok: true, added: true, role };
}

/** Apply a dropdown selection (add selected, remove unselected). */
export async function applyMenuSelection(member, config, selectedRoleIds, settings) {
  const options = Array.isArray(config.options) ? config.options : [];
  const allowed = new Set(options.map((o) => o.roleId));
  const selected = new Set(selectedRoleIds.filter((id) => allowed.has(id)));

  if (config.maxRoles > 0 && selected.size > config.maxRoles) {
    return { ok: false, reason: `You can only select up to ${config.maxRoles} role(s).` };
  }
  if (config.requiredRoleId && !member.roles.cache.has(config.requiredRoleId)) {
    return { ok: false, reason: 'You do not have the required role to use this menu.' };
  }

  const added = [];
  const removed = [];
  for (const option of options) {
    const role = member.guild.roles.cache.get(option.roleId);
    if (!role) continue;
    const botCheck = canManageRole({ member: member.guild.members.me, role, botMember: member.guild.members.me, settings });
    if (!botCheck.ok) continue;
    const has = member.roles.cache.has(option.roleId);
    if (selected.has(option.roleId) && !has) {
      await member.roles.add(role, 'Role menu');
      added.push(option.roleId);
      if (config.temporarySeconds) {
        await prisma.temporaryPunishment.create({
          data: {
            guildId: member.guild.id,
            userId: member.id,
            type: 'role',
            targetId: option.roleId,
            expiresAt: new Date(Date.now() + config.temporarySeconds * 1000),
            reason: `Temporary role from ${config.name}`,
          },
        });
      }
    } else if (!selected.has(option.roleId) && has) {
      await member.roles.remove(role, 'Role menu');
      removed.push(option.roleId);
    }
  }
  return { ok: true, added, removed };
}

/** Match a reaction emoji against a configured option emoji string. */
export function emojiMatches(configured, reactionEmoji) {
  if (!configured) return false;
  const target = normalizeEmoji(configured);
  const name = normalizeEmoji(reactionEmoji.name);
  if (target === name) return true;
  if (reactionEmoji.id && (target === reactionEmoji.id || target === `<:${reactionEmoji.name}:${reactionEmoji.id}>`)) return true;
  return false;
}

export async function getSettingsSafe(guildId) {
  return getSettings(guildId);
}
