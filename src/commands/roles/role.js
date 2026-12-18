import { SlashCommandBuilder, PermissionFlagsBits, ChannelType, EmbedBuilder } from 'discord.js';
import { getSettings, prisma } from '../../core/db.js';
import { brandEmbed, BRAND } from '../../core/embeds.js';
import { canManageRole, canGrantPermissions } from '../../core/permissions.js';
import { confirmAction } from '../../core/confirm.js';
import { deny } from '../../modules/moderation/commandHelpers.js';
import { createRolePanel, buildRolePanelPayload, invalidateRoleConfigCache } from '../../modules/roles/service.js';
import { parseDuration, formatDuration } from '../../core/utils.js';

function parseRoleIds(input) {
  const ids = new Set();
  const re = /<@&(\d{15,25})>|(\d{15,25})/g;
  let m;
  while ((m = re.exec(input)) !== null) ids.add(m[1] || m[2]);
  return [...ids];
}

export default {
  data: new SlashCommandBuilder()
    .setName('role')
    .setDescription('Manage roles, self-assignable role panels and autoroles')
    .addSubcommand((sub) =>
      sub.setName('add').setDescription('Give a role to a member')
        .addUserOption((o) => o.setName('user').setDescription('Member').setRequired(true))
        .addRoleOption((o) => o.setName('role').setDescription('Role to give').setRequired(true)))
    .addSubcommand((sub) =>
      sub.setName('remove').setDescription('Remove a role from a member')
        .addUserOption((o) => o.setName('user').setDescription('Member').setRequired(true))
        .addRoleOption((o) => o.setName('role').setDescription('Role to remove').setRequired(true)))
    .addSubcommand((sub) =>
      sub.setName('create').setDescription('Create a new role')
        .addStringOption((o) => o.setName('name').setDescription('Role name').setRequired(true).setMaxLength(100))
        .addStringOption((o) => o.setName('color').setDescription('Hex color, e.g. #8b5cf6'))
        .addBooleanOption((o) => o.setName('hoist').setDescription('Show separately in the member list'))
        .addBooleanOption((o) => o.setName('mentionable').setDescription('Allow anyone to mention this role'))
        .addStringOption((o) => o.setName('permissions').setDescription('Comma-separated permission names, e.g. ManageMessages, KickMembers')))
    .addSubcommand((sub) =>
      sub.setName('delete').setDescription('Delete a role (requires confirmation)')
        .addRoleOption((o) => o.setName('role').setDescription('Role to delete').setRequired(true)))
    .addSubcommand((sub) =>
      sub.setName('info').setDescription('Show information about a role')
        .addRoleOption((o) => o.setName('role').setDescription('Role').setRequired(true)))
    .addSubcommand((sub) => sub.setName('list').setDescription('List all roles in the server'))
    .addSubcommand((sub) =>
      sub.setName('autorole').setDescription('Toggle a role as an autorole for new members')
        .addRoleOption((o) => o.setName('role').setDescription('Role to toggle').setRequired(true)))
    .addSubcommand((sub) =>
      sub.setName('reaction').setDescription('Create a reaction role on a message')
        .addChannelOption((o) => o.setName('channel').setDescription('Channel containing the message').addChannelTypes(ChannelType.GuildText).setRequired(true))
        .addStringOption((o) => o.setName('message_id').setDescription('Message ID to attach the reaction role to').setRequired(true))
        .addRoleOption((o) => o.setName('role').setDescription('Role to grant').setRequired(true))
        .addStringOption((o) => o.setName('emoji').setDescription('Emoji to react with').setRequired(true)))
    .addSubcommand((sub) =>
      sub.setName('button').setDescription('Create a button role panel')
        .addChannelOption((o) => o.setName('channel').setDescription('Channel for the panel').addChannelTypes(ChannelType.GuildText).setRequired(true))
        .addRoleOption((o) => o.setName('role').setDescription('Role granted by the button').setRequired(true))
        .addStringOption((o) => o.setName('label').setDescription('Button label').setMaxLength(80))
        .addStringOption((o) => o.setName('emoji').setDescription('Button emoji'))
        .addStringOption((o) => o.setName('title').setDescription('Panel title').setMaxLength(256))
        .addStringOption((o) => o.setName('description').setDescription('Panel description').setMaxLength(2000))
        .addStringOption((o) => o.setName('message_id').setDescription('Append this button to an existing panel message')))
    .addSubcommand((sub) =>
      sub.setName('menu').setDescription('Create a dropdown role menu')
        .addChannelOption((o) => o.setName('channel').setDescription('Channel for the panel').addChannelTypes(ChannelType.GuildText).setRequired(true))
        .addStringOption((o) => o.setName('roles').setDescription('Roles (mentions or IDs, comma-separated)').setRequired(true))
        .addStringOption((o) => o.setName('title').setDescription('Panel title').setMaxLength(256))
        .addStringOption((o) => o.setName('description').setDescription('Panel description').setMaxLength(2000))
        .addIntegerOption((o) => o.setName('max_roles').setDescription('Maximum roles a member may select').setMinValue(0).setMaxValue(25))
        .addStringOption((o) => o.setName('temporary').setDescription('Roles expire after this duration, e.g. 7d')))
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles)
    .setDMPermission(false),
  category: 'roles',

  async execute(interaction) {
    const { guild, member } = interaction;
    if (!member.permissions.has(PermissionFlagsBits.ManageRoles)) {
      return deny(interaction, 'Permission denied', 'You need the **Manage Roles** permission.');
    }
    if (!guild.members.me.permissions.has(PermissionFlagsBits.ManageRoles)) {
      return deny(interaction, 'Missing bot permission', 'I need the **Manage Roles** permission to do that.');
    }

    const settings = await getSettings(guild.id);
    const sub = interaction.options.getSubcommand();

    // ── add / remove ────────────────────────────────────────────────
    if (sub === 'add' || sub === 'remove') {
      const user = interaction.options.getUser('user');
      const role = interaction.options.getRole('role');
      const check = canManageRole({ member, role, botMember: guild.members.me, settings });
      if (!check.ok) return deny(interaction, 'Cannot manage that role', check.reason);
      const target = await guild.members.fetch(user.id).catch(() => null);
      if (!target) return deny(interaction, 'Member not found', 'That user is not in this server.');

      try {
        if (sub === 'add') await target.roles.add(role, `Role added by ${interaction.user.tag}`);
        else await target.roles.remove(role, `Role removed by ${interaction.user.tag}`);
      } catch (err) {
        return deny(interaction, 'Action failed', err.message);
      }
      return interaction.reply({
        embeds: [brandEmbed({ title: sub === 'add' ? 'Role added' : 'Role removed', description: `<@&${role.id}> ${sub === 'add' ? 'given to' : 'removed from'} <@${user.id}>.`, color: BRAND.success })],
        ephemeral: true,
      });
    }

    // ── create ──────────────────────────────────────────────────────
    if (sub === 'create') {
      const name = interaction.options.getString('name');
      const colorInput = interaction.options.getString('color');
      let color = 0;
      if (colorInput) {
        if (!/^#?[0-9a-fA-F]{6}$/.test(colorInput)) return deny(interaction, 'Invalid color', 'Use a hex color like `#8b5cf6`.');
        color = Number.parseInt(colorInput.replace('#', ''), 16);
      }
      const permsInput = interaction.options.getString('permissions');
      let permissions = 0n;
      if (permsInput) {
        for (const raw of permsInput.split(/[,\s]+/).filter(Boolean)) {
          const key = Object.keys(PermissionFlagsBits).find((k) => k.toLowerCase() === raw.toLowerCase());
          if (!key) return deny(interaction, 'Unknown permission', `\`${raw}\` is not a valid permission name.`);
          permissions |= PermissionFlagsBits[key];
        }
        if (!canGrantPermissions(member, permissions)) {
          return deny(interaction, 'Permission escalation blocked', 'You cannot grant permissions you do not have yourself.');
        }
      }

      try {
        const role = await guild.roles.create({
          name,
          color,
          hoist: interaction.options.getBoolean('hoist') ?? false,
          mentionable: interaction.options.getBoolean('mentionable') ?? false,
          permissions,
          reason: `Created by ${interaction.user.tag}`,
        });
        return interaction.reply({
          embeds: [brandEmbed({ title: 'Role created', description: `<@&${role.id}> was created.`, color: BRAND.success, fields: [{ name: 'Position', value: String(role.position), inline: true }] })],
          ephemeral: true,
        });
      } catch (err) {
        return deny(interaction, 'Could not create role', err.message);
      }
    }

    // ── delete ──────────────────────────────────────────────────────
    if (sub === 'delete') {
      const role = interaction.options.getRole('role');
      const check = canManageRole({ member, role, botMember: guild.members.me, settings });
      if (!check.ok) return deny(interaction, 'Cannot delete that role', check.reason);
      const confirmed = await confirmAction(interaction, {
        title: 'Delete role?',
        description: `This will permanently delete <@&${role.id}> and remove it from **${role.members.size}** member(s).`,
        confirmLabel: 'Delete role',
      });
      if (!confirmed) return;
      try {
        await role.delete(`Deleted by ${interaction.user.tag}`);
      } catch (err) {
        return interaction.followUp({ embeds: [brandEmbed({ title: 'Delete failed', description: err.message, color: BRAND.danger })], ephemeral: true });
      }
      return interaction.followUp({ embeds: [brandEmbed({ title: 'Role deleted', description: `**${role.name}** was deleted.`, color: BRAND.success })], ephemeral: true });
    }

    // ── info ────────────────────────────────────────────────────────
    if (sub === 'info') {
      const role = interaction.options.getRole('role');
      const embed = new EmbedBuilder()
        .setColor(role.color || BRAND.color)
        .setTitle(`Role • ${role.name}`)
        .addFields(
          { name: 'ID', value: `\`${role.id}\``, inline: true },
          { name: 'Position', value: String(role.position), inline: true },
          { name: 'Members', value: String(role.members.size), inline: true },
          { name: 'Color', value: role.hexColor, inline: true },
          { name: 'Hoisted', value: role.hoist ? 'Yes' : 'No', inline: true },
          { name: 'Mentionable', value: role.mentionable ? 'Yes' : 'No', inline: true },
          { name: 'Managed', value: role.managed ? 'Yes' : 'No', inline: true },
          { name: 'Created', value: `<t:${Math.floor(role.createdTimestamp / 1000)}:R>`, inline: true },
          { name: 'Key permissions', value: role.permissions.toArray().slice(0, 12).join(', ') || 'None', inline: false },
        );
      return interaction.reply({ embeds: [embed], ephemeral: true });
    }

    // ── list ────────────────────────────────────────────────────────
    if (sub === 'list') {
      const roles = [...guild.roles.cache.values()].sort((a, b) => b.position - a.position).slice(0, 40);
      const lines = roles.map((r) => `<@&${r.id}> • ${r.members.size} member(s) • pos ${r.position}`);
      return interaction.reply({
        embeds: [brandEmbed({ title: `Roles (${guild.roles.cache.size})`, description: lines.join('\n').slice(0, 4000), color: BRAND.color })],
        ephemeral: true,
      });
    }

    // ── autorole toggle ─────────────────────────────────────────────
    if (sub === 'autorole') {
      const role = interaction.options.getRole('role');
      const check = canManageRole({ member, role, botMember: guild.members.me, settings });
      if (!check.ok) return deny(interaction, 'Cannot use that role', check.reason);
      const existing = await prisma.welcomeConfiguration.findUnique({ where: { guildId: guild.id } });
      const current = existing?.autoroleIds ?? [];
      const isSet = current.includes(role.id);
      const next = isSet ? current.filter((id) => id !== role.id) : [...current, role.id];
      await prisma.welcomeConfiguration.upsert({
        where: { guildId: guild.id },
        update: { autoroleIds: next },
        create: { guildId: guild.id, autoroleIds: next },
      });
      return interaction.reply({
        embeds: [brandEmbed({ title: isSet ? 'Autorole removed' : 'Autorole added', description: `<@&${role.id}> will ${isSet ? 'no longer' : 'now'} be granted automatically to new members.`, color: BRAND.success })],
        ephemeral: true,
      });
    }

    // ── reaction role ───────────────────────────────────────────────
    if (sub === 'reaction') {
      const channel = interaction.options.getChannel('channel');
      const messageId = interaction.options.getString('message_id').trim();
      const role = interaction.options.getRole('role');
      const emoji = interaction.options.getString('emoji').trim();
      const check = canManageRole({ member, role, botMember: guild.members.me, settings });
      if (!check.ok) return deny(interaction, 'Cannot use that role', check.reason);

      const message = await channel.messages.fetch(messageId).catch(() => null);
      if (!message) return deny(interaction, 'Message not found', 'I could not find that message in the selected channel.');

      const existing = await prisma.roleConfiguration.findFirst({ where: { guildId: guild.id, messageId, type: 'reaction', active: true } });
      if (existing) {
        const options = Array.isArray(existing.options) ? existing.options : [];
        if (options.some((o) => o.roleId === role.id)) return deny(interaction, 'Already configured', 'That role is already attached to this message.');
        if (options.length >= 20) return deny(interaction, 'Limit reached', 'A message can have at most 20 reaction roles.');
        const updated = await prisma.roleConfiguration.update({ where: { id: existing.id }, data: { options: [...options, { roleId: role.id, emoji, label: role.name }] } });
        try { await message.react(emoji); } catch (err) { return deny(interaction, 'Invalid emoji', `Discord rejected that emoji: ${err.message}`); }
        invalidateRoleConfigCache(messageId);
        return interaction.reply({ embeds: [brandEmbed({ title: 'Reaction role added', description: `${emoji} → <@&${role.id}> on [this message](${message.url}).`, color: BRAND.success })], ephemeral: true });
      }

      try {
        const { config } = await createRolePanel({
          guild,
          channel,
          type: 'reaction',
          name: 'Reaction Roles',
          description: 'React to get a role.',
          options: [{ roleId: role.id, emoji, label: role.name }],
          createdBy: interaction.user.id,
          existingMessageId: messageId,
        });
        return interaction.reply({ embeds: [brandEmbed({ title: 'Reaction role created', description: `${emoji} → <@&${role.id}> on [this message](${message.url}).`, color: BRAND.success, footer: `Config ${config.id}` })], ephemeral: true });
      } catch (err) {
        return deny(interaction, 'Could not create reaction role', err.message);
      }
    }

    // ── button panel ────────────────────────────────────────────────
    if (sub === 'button') {
      const channel = interaction.options.getChannel('channel');
      const role = interaction.options.getRole('role');
      const label = interaction.options.getString('label') || role.name;
      const emoji = interaction.options.getString('emoji') || null;
      const title = interaction.options.getString('title') || 'Role Menu';
      const description = interaction.options.getString('description') || 'Click a button to get or remove a role.';
      const messageId = interaction.options.getString('message_id');
      const check = canManageRole({ member, role, botMember: guild.members.me, settings });
      if (!check.ok) return deny(interaction, 'Cannot use that role', check.reason);

      if (messageId) {
        const existing = await prisma.roleConfiguration.findFirst({ where: { guildId: guild.id, messageId, type: 'button', active: true } });
        if (!existing) return deny(interaction, 'Panel not found', 'No button panel is configured for that message.');
        const options = Array.isArray(existing.options) ? existing.options : [];
        if (options.length >= 5) return deny(interaction, 'Limit reached', 'A button panel can have at most 5 buttons.');
        if (options.some((o) => o.roleId === role.id)) return deny(interaction, 'Already configured', 'That role is already on this panel.');
        const updated = await prisma.roleConfiguration.update({ where: { id: existing.id }, data: { options: [...options, { roleId: role.id, label, emoji }] } });
        const message = await channel.messages.fetch(messageId).catch(() => null);
        if (message) await message.edit(buildRolePanelPayload(updated)).catch(() => {});
        invalidateRoleConfigCache(messageId);
        return interaction.reply({ embeds: [brandEmbed({ title: 'Button added', description: `Added a button for <@&${role.id}>.`, color: BRAND.success })], ephemeral: true });
      }

      try {
        const { message } = await createRolePanel({
          guild,
          channel,
          type: 'button',
          name: title,
          description,
          options: [{ roleId: role.id, label, emoji }],
          createdBy: interaction.user.id,
        });
        return interaction.reply({ embeds: [brandEmbed({ title: 'Button panel created', description: `Posted in <#${channel.id}>: ${message.url}`, color: BRAND.success })], ephemeral: true });
      } catch (err) {
        return deny(interaction, 'Could not create panel', err.message);
      }
    }

    // ── dropdown menu ───────────────────────────────────────────────
    if (sub === 'menu') {
      const channel = interaction.options.getChannel('channel');
      const roleIds = parseRoleIds(interaction.options.getString('roles'));
      const title = interaction.options.getString('title') || 'Role Menu';
      const description = interaction.options.getString('description') || 'Select your roles from the dropdown below.';
      const maxRoles = interaction.options.getInteger('max_roles') ?? 0;
      const tempInput = interaction.options.getString('temporary');
      let temporarySeconds = null;
      if (tempInput) {
        temporarySeconds = parseDuration(tempInput);
        if (!temporarySeconds) return deny(interaction, 'Invalid duration', 'Use a format like `7d`, `12h`.');
      }
      if (!roleIds.length) return deny(interaction, 'No roles', 'Provide at least one role mention or ID.');
      if (roleIds.length > 25) return deny(interaction, 'Too many roles', 'A dropdown can hold at most 25 roles.');

      const options = [];
      for (const roleId of roleIds) {
        const role = guild.roles.cache.get(roleId);
        if (!role) return deny(interaction, 'Role not found', `Role \`${roleId}\` does not exist in this server.`);
        const check = canManageRole({ member, role, botMember: guild.members.me, settings });
        if (!check.ok) return deny(interaction, 'Cannot use that role', check.reason);
        options.push({ roleId, label: role.name, emoji: null, description: null });
      }

      try {
        const { message } = await createRolePanel({
          guild,
          channel,
          type: 'menu',
          name: title,
          description,
          options,
          maxRoles,
          temporarySeconds,
          createdBy: interaction.user.id,
        });
        return interaction.reply({
          embeds: [brandEmbed({
            title: 'Role menu created',
            description: `Posted in <#${channel.id}>: ${message.url}`,
            color: BRAND.success,
            fields: [
              { name: 'Roles', value: String(options.length), inline: true },
              { name: 'Max per member', value: maxRoles > 0 ? String(maxRoles) : 'Unlimited', inline: true },
              { name: 'Temporary', value: temporarySeconds ? formatDuration(temporarySeconds) : 'Permanent', inline: true },
            ],
          })],
          ephemeral: true,
        });
      } catch (err) {
        return deny(interaction, 'Could not create menu', err.message);
      }
    }
  },
};
