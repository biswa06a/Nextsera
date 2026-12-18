import { SlashCommandBuilder, PermissionFlagsBits, ChannelType } from 'discord.js';
import { getSettings, createCase } from '../../core/db.js';
import { logModeration } from '../../core/logging.js';
import { brandEmbed, BRAND } from '../../core/embeds.js';
import { parseDuration, formatDuration } from '../../core/utils.js';
import { requireMod, requireBotPermission, deny } from '../../modules/moderation/commandHelpers.js';

export default {
  data: new SlashCommandBuilder()
    .setName('slowmode')
    .setDescription('Set slowmode for a text channel')
    .addStringOption((o) => o.setName('duration').setDescription('Delay between messages, e.g. 5s, 1m, or 0 to disable').setRequired(true))
    .addChannelOption((o) => o.setName('channel').setDescription('Channel (defaults to current)').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement))
    .setDMPermission(false),
  category: 'moderation',

  async execute(interaction) {
    const { guild } = interaction;
    const settings = await getSettings(guild.id);
    if (!(await requireMod(interaction, settings, PermissionFlagsBits.ManageChannels))) return;
    if (!(await requireBotPermission(interaction, PermissionFlagsBits.ManageChannels, 'Manage Channels'))) return;

    const input = interaction.options.getString('duration').trim();
    const channel = interaction.options.getChannel('channel') ?? interaction.channel;

    let seconds = 0;
    if (input !== '0' && input !== 'off') {
      seconds = parseDuration(input);
      if (!seconds) return deny(interaction, 'Invalid duration', 'Use a format like `5s`, `1m`, or `0` to disable.');
      if (seconds > 21600) return deny(interaction, 'Duration too long', 'Discord slowmode can be at most 6 hours (21600 seconds).');
    }

    if (!channel?.isTextBased?.() || channel.type === ChannelType.DM) {
      return deny(interaction, 'Invalid channel', 'Slowmode only works on server text channels.');
    }

    await interaction.deferReply();
    try {
      await channel.setRateLimitPerUser(seconds, `Slowmode set by ${interaction.user.tag}`);
    } catch (err) {
      return interaction.editReply({ embeds: [brandEmbed({ title: 'Failed to set slowmode', description: err.message, color: BRAND.danger })] });
    }

    const modCase = await createCase({
      guildId: guild.id,
      type: 'slowmode',
      targetId: channel.id,
      targetTag: `#${channel.name}`,
      moderatorId: interaction.user.id,
      moderatorTag: interaction.user.tag,
      reason: seconds ? `Slowmode set to ${formatDuration(seconds)}` : 'Slowmode disabled',
      metadata: { channelId: channel.id, seconds },
    });

    await logModeration(guild, {
      action: 'Slowmode',
      moderator: interaction.user,
      target: { id: channel.id },
      reason: seconds ? `Slowmode set to ${formatDuration(seconds)} in <#${channel.id}>` : `Slowmode disabled in <#${channel.id}>`,
      caseNumber: modCase.caseNumber,
    });

    await interaction.editReply({
      embeds: [
        brandEmbed({
          title: 'Slowmode Updated',
          description: seconds ? `Slowmode in <#${channel.id}> set to **${formatDuration(seconds)}**.` : `Slowmode disabled in <#${channel.id}>.`,
          color: BRAND.success,
          fields: [{ name: 'Case', value: `#${modCase.caseNumber}`, inline: true }],
        }),
      ],
    });
  },
};
