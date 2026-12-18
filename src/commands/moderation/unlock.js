import { SlashCommandBuilder, PermissionFlagsBits, ChannelType } from 'discord.js';
import { getSettings, createCase } from '../../core/db.js';
import { logModeration } from '../../core/logging.js';
import { brandEmbed, BRAND } from '../../core/embeds.js';
import { requireMod, requireBotPermission, deny } from '../../modules/moderation/commandHelpers.js';

export default {
  data: new SlashCommandBuilder()
    .setName('unlock')
    .setDescription('Unlock a channel so members can send messages again')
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
    const reason = interaction.options.getString('reason') || 'Channel unlocked';
    if (!channel?.permissionOverwrites) return deny(interaction, 'Invalid channel', 'That channel cannot be unlocked.');

    await interaction.deferReply();
    try {
      // Remove the explicit deny so the channel inherits category/server defaults.
      await channel.permissionOverwrites.edit(guild.roles.everyone, { SendMessages: null }, { reason: `${reason} • by ${interaction.user.tag}` });
    } catch (err) {
      return interaction.editReply({ embeds: [brandEmbed({ title: 'Unlock failed', description: err.message, color: BRAND.danger })] });
    }

    const modCase = await createCase({
      guildId: guild.id,
      type: 'unlock',
      targetId: channel.id,
      targetTag: `#${channel.name}`,
      moderatorId: interaction.user.id,
      moderatorTag: interaction.user.tag,
      reason,
      metadata: { channelId: channel.id },
    });

    await logModeration(guild, { action: 'Channel Unlock', moderator: interaction.user, target: { id: channel.id }, reason: `${reason} • <#${channel.id}>`, caseNumber: modCase.caseNumber });

    await interaction.editReply({
      embeds: [
        brandEmbed({
          title: 'Channel Unlocked',
          description: `<#${channel.id}> is now unlocked.`,
          color: BRAND.success,
          fields: [{ name: 'Case', value: `#${modCase.caseNumber}`, inline: true }],
        }),
      ],
    });
  },
};
