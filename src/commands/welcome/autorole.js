import { SlashCommandBuilder, PermissionFlagsBits } from 'discord.js';
import { getSettings, prisma } from '../../core/db.js';
import { brandEmbed, BRAND } from '../../core/embeds.js';
import { canManageRole } from '../../core/permissions.js';
import { deny } from '../../modules/moderation/commandHelpers.js';

export default {
  data: new SlashCommandBuilder()
    .setName('autorole')
    .setDescription('Manage roles automatically granted to new members')
    .addSubcommand((sub) =>
      sub.setName('add').setDescription('Add an autorole')
        .addRoleOption((o) => o.setName('role').setDescription('Role to grant on join').setRequired(true)))
    .addSubcommand((sub) =>
      sub.setName('remove').setDescription('Remove an autorole')
        .addRoleOption((o) => o.setName('role').setDescription('Role to stop granting').setRequired(true)))
    .addSubcommand((sub) => sub.setName('list').setDescription('List configured autoroles'))
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles)
    .setDMPermission(false),
  category: 'welcome',

  async execute(interaction) {
    const { guild, member } = interaction;
    if (!member.permissions.has(PermissionFlagsBits.ManageRoles)) {
      return deny(interaction, 'Permission denied', 'You need the **Manage Roles** permission to configure autoroles.');
    }
    const settings = await getSettings(guild.id);
    const sub = interaction.options.getSubcommand();
    const existing = await prisma.welcomeConfiguration.findUnique({ where: { guildId: guild.id } });
    const current = existing?.autoroleIds ?? [];

    if (sub === 'list') {
      const roles = current.map((id) => `<@&${id}>`).join(', ') || 'None';
      return interaction.reply({
        embeds: [brandEmbed({ title: 'Autoroles', description: roles, color: BRAND.color, footer: 'Granted on join, or after verification when verification is enabled.' })],
        ephemeral: true,
      });
    }

    const role = interaction.options.getRole('role');
    const check = canManageRole({ member, role, botMember: guild.members.me, settings });
    if (!check.ok) return deny(interaction, 'Cannot use that role', check.reason);

    if (sub === 'add') {
      if (current.includes(role.id)) return deny(interaction, 'Already added', `<@&${role.id}> is already an autorole.`);
      if (current.length >= 25) return deny(interaction, 'Limit reached', 'You can configure at most 25 autoroles.');
      const next = [...current, role.id];
      await prisma.welcomeConfiguration.upsert({
        where: { guildId: guild.id },
        update: { autoroleIds: next },
        create: { guildId: guild.id, autoroleIds: next },
      });
      return interaction.reply({
        embeds: [brandEmbed({ title: 'Autorole added', description: `<@&${role.id}> will be granted to new members.`, color: BRAND.success })],
        ephemeral: true,
      });
    }

    // remove
    if (!current.includes(role.id)) return deny(interaction, 'Not an autorole', `<@&${role.id}> is not configured as an autorole.`);
    const next = current.filter((id) => id !== role.id);
    await prisma.welcomeConfiguration.upsert({
      where: { guildId: guild.id },
      update: { autoroleIds: next },
      create: { guildId: guild.id, autoroleIds: next },
    });
    return interaction.reply({
      embeds: [brandEmbed({ title: 'Autorole removed', description: `<@&${role.id}> will no longer be granted automatically.`, color: BRAND.success })],
      ephemeral: true,
    });
  },
};
