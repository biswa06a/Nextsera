import { SlashCommandBuilder, PermissionFlagsBits, ChannelType, ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { getSettings, updateSettings, prisma } from '../../core/db.js';
import { brandEmbed, BRAND } from '../../core/embeds.js';
import { canManageRole } from '../../core/permissions.js';
import { deny } from '../../modules/moderation/commandHelpers.js';

export default {
  data: new SlashCommandBuilder()
    .setName('verify')
    .setDescription('Set up button-based member verification')
    .addSubcommand((sub) =>
      sub.setName('setup').setDescription('Configure verification and post the verification panel')
        .addChannelOption((o) => o.setName('channel').setDescription('Channel where the verification panel is posted').addChannelTypes(ChannelType.GuildText).setRequired(true))
        .addRoleOption((o) => o.setName('role').setDescription('Role granted after verifying').setRequired(true))
        .addRoleOption((o) => o.setName('unverified_role').setDescription('Role given to members until they verify (optional)'))
        .addStringOption((o) => o.setName('title').setDescription('Panel title').setMaxLength(256))
        .addStringOption((o) => o.setName('description').setDescription('Panel description').setMaxLength(2000))
        .addStringOption((o) => o.setName('button_label').setDescription('Text on the verify button').setMaxLength(80))
        .addStringOption((o) => o.setName('rules').setDescription('Rules text shown in the panel').setMaxLength(2000))
        .addBooleanOption((o) => o.setName('enabled').setDescription('Enable verification after setup (default true)')))
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .setDMPermission(false),
  category: 'welcome',

  async execute(interaction) {
    const { guild, member } = interaction;
    if (!member.permissions.has(PermissionFlagsBits.ManageGuild)) {
      return deny(interaction, 'Permission denied', 'You need the **Manage Server** permission to configure verification.');
    }

    const settings = await getSettings(guild.id);
    const channel = interaction.options.getChannel('channel');
    const role = interaction.options.getRole('role');
    const unverified = interaction.options.getRole('unverified_role');
    const title = interaction.options.getString('title') || settings.verifyTitle || 'Verification';
    const description = interaction.options.getString('description') || settings.verifyDescription;
    const buttonLabel = interaction.options.getString('button_label') || settings.verifyButtonLabel || 'Verify';
    const rules = interaction.options.getString('rules');
    const enabled = interaction.options.getBoolean('enabled') ?? true;

    const roleCheck = canManageRole({ member, role, botMember: guild.members.me, settings });
    if (!roleCheck.ok) return deny(interaction, 'Cannot use that role', roleCheck.reason);
    if (unverified) {
      const unverifiedCheck = canManageRole({ member, role: unverified, botMember: guild.members.me, settings });
      if (!unverifiedCheck.ok) return deny(interaction, 'Cannot use the unverified role', unverifiedCheck.reason);
      if (unverified.id === role.id) return deny(interaction, 'Invalid roles', 'The verified and unverified roles must be different.');
    }

    await interaction.deferReply({ ephemeral: true });

    const panelDescription = rules ? `${description}\n\n${rules}` : description;
    const embed = brandEmbed({ title, description: panelDescription, color: BRAND.color, footer: "NEXT'S ERA • Verification" });
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('verify:start').setLabel(buttonLabel).setStyle(ButtonStyle.Success).setEmoji('✅'),
    );

    let panelMessage;
    try {
      panelMessage = await channel.send({ embeds: [embed], components: [row] });
    } catch (err) {
      return interaction.editReply({ embeds: [brandEmbed({ title: 'Could not post panel', description: err.message, color: BRAND.danger })] });
    }

    await updateSettings(guild.id, {
      verifyEnabled: enabled,
      verifyChannelId: channel.id,
      verifyMessageId: panelMessage.id,
      verifyRoleId: role.id,
      unverifiedRoleId: unverified?.id ?? null,
      verifyTitle: title,
      verifyDescription: description,
      verifyButtonLabel: buttonLabel,
      verifyRulesText: rules ?? settings.verifyRulesText ?? null,
    });

    return interaction.editReply({
      embeds: [
        brandEmbed({
          title: 'Verification configured',
          description: `Panel posted in <#${channel.id}>.`,
          color: BRAND.success,
          fields: [
            { name: 'Verified role', value: `<@&${role.id}>`, inline: true },
            { name: 'Unverified role', value: unverified ? `<@&${unverified.id}>` : 'Not set', inline: true },
            { name: 'Status', value: enabled ? 'Enabled' : 'Disabled', inline: true },
          ],
        }),
      ],
    });
  },
};
