import { SlashCommandBuilder, PermissionFlagsBits, ChannelType } from 'discord.js';
import { getSettings, createCase } from '../../core/db.js';
import { logModeration } from '../../core/logging.js';
import { brandEmbed, BRAND } from '../../core/embeds.js';
import { requireMod, requireBotPermission, deny } from '../../modules/moderation/commandHelpers.js';

export default {
  data: new SlashCommandBuilder()
    .setName('lock')
    .setDescription('Lock a channel so members cannot send messages')
    .addChannelOption((o) => o.setName('channel').setDescription('Channel (defaults to current)').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildVoice))
    .addStringOption((o) => o.setName('reason').setDescription('Reason').setMaxLength(500))
    .setDMPermission(false),
  category: 'moderation',

  async execute(interaction) {
    const { guild } = interaction;
    const settings = await getSettings(guild.id);
    if (!(await requireMod(interaction, settings, PermissionFlagsBits.ManageChannels))) return;
    if (!(await requireBotPermission(interaction, PermissionFlagsBits.ManageChannels, 'Manage Channels'))) return;

    const channel = interaction.options.getChannel('channel') ?? interaction.channel;
    const reason = interaction.options.getString('reason') || 'Channel locked';
    if (!channel?.permissionOverwrites) return deny(interaction, 'Invalid channel', 'That channel cannot be locked.');

    await interaction.deferReply();
    try {
      await channel.permissionOverwrites.edit(guild.roles.everyone, { SendMessages: false }, { reason: `${reason} • by ${interaction.user.tag}` });
    } catch (err) {
      return interaction.editReply({ embeds: [brandEmbed({ title: 'Lock failed', description: err.message, color: BRAND.danger })] });
    }

    const modCase = await createCase({
      guildId: guild.id,
      type: 'lock',
      targetId: channel.id,
      targetTag: `#${channel.name}`,
      moderatorId: interaction.user.id,
      moderatorTag: interaction.user.tag,
      reason,
      metadata: { channelId: channel.id },
    });

    await logModeration(guild, { action: 'Channel Lock', moderator: interaction.user, target: { id: channel.id }, reason: `${reason} • <#${channel.id}>`, caseNumber: modCase.caseNumber });

    await interaction.editReply({
      embeds: [
        brandEmbed({
          title: 'Channel Locked',
          description: `<#${channel.id}> is now locked.`,
          color: BRAND.warning,
          fields: [{ name: 'Case', value: `#${modCase.caseNumber}`, inline: true }],
        }),
      ],
    });
  },
};
