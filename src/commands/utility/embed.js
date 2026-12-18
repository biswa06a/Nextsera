import { SlashCommandBuilder, PermissionFlagsBits, ChannelType, EmbedBuilder } from 'discord.js';
import { successEmbed, errorEmbed } from '../../core/embeds.js';
import { deny } from '../../modules/moderation/commandHelpers.js';

function parseColor(input) {
  if (!input) return null;
  const cleaned = String(input).trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) return Number.parseInt(cleaned, 16);
  return null;
}

export default {
  data: new SlashCommandBuilder()
    .setName('embed')
    .setDescription('Build and send a custom embed')
    .addChannelOption((o) => o.setName('channel').setDescription('Channel to send in (default: current)').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement))
    .addStringOption((o) => o.setName('title').setDescription('Embed title').setMaxLength(256))
    .addStringOption((o) => o.setName('description').setDescription('Embed description').setMaxLength(4000))
    .addStringOption((o) => o.setName('color').setDescription('Hex color, e.g. #8b5cf6'))
    .addStringOption((o) => o.setName('image').setDescription('Image URL'))
    .addStringOption((o) => o.setName('thumbnail').setDescription('Thumbnail URL'))
    .addStringOption((o) => o.setName('footer').setDescription('Footer text').setMaxLength(2048))
    .addStringOption((o) => o.setName('author').setDescription('Author name').setMaxLength(256))
    .addStringOption((o) => o.setName('content').setDescription('Plain text content above the embed').setMaxLength(2000))
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .setDMPermission(false),
  category: 'utility',

  async execute(interaction) {
    if (!interaction.member.permissions.has(PermissionFlagsBits.ManageMessages)) {
      return deny(interaction, 'Permission denied', 'You need the **Manage Messages** permission to send embeds.');
    }

    const channel = interaction.options.getChannel('channel') ?? interaction.channel;
    if (!channel?.isTextBased?.()) return deny(interaction, 'Invalid channel', 'Embeds must be sent to a text channel.');

    const title = interaction.options.getString('title');
    const description = interaction.options.getString('description');
    const colorInput = interaction.options.getString('color');
    const image = interaction.options.getString('image');
    const thumbnail = interaction.options.getString('thumbnail');
    const footer = interaction.options.getString('footer');
    const author = interaction.options.getString('author');
    const content = interaction.options.getString('content');

    if (!title && !description && !image && !thumbnail && !author) {
      return deny(interaction, 'Empty embed', 'Provide at least a title, description, image, thumbnail, or author.');
    }

    const color = parseColor(colorInput);
    if (colorInput && color === null) {
      return deny(interaction, 'Invalid color', 'Use a 6-digit hex color such as `#8b5cf6`.');
    }

    const embed = new EmbedBuilder().setColor(color ?? 0x8b5cf6);
    if (title) embed.setTitle(title);
    if (description) embed.setDescription(description);
    if (image) embed.setImage(image);
    if (thumbnail) embed.setThumbnail(thumbnail);
    if (footer) embed.setFooter({ text: footer });
    if (author) embed.setAuthor({ name: author });

    try {
      await channel.send({ content: content || undefined, embeds: [embed] });
    } catch (err) {
      return interaction.reply({ embeds: [errorEmbed('Could not send embed', err.message)], ephemeral: true });
    }

    return interaction.reply({ embeds: [successEmbed('Embed sent', `Posted in <#${channel.id}>.`)], ephemeral: true });
  },
};
