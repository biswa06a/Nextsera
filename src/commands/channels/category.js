import { SlashCommandBuilder, PermissionFlagsBits, ChannelType } from 'discord.js';
import { brandEmbed, BRAND } from '../../core/embeds.js';
import { deny } from '../../modules/moderation/commandHelpers.js';
import { logEvent } from '../../core/logging.js';

export default {
  data: new SlashCommandBuilder()
    .setName('category')
    .setDescription('Manage channel categories')
    .addSubcommand((sub) =>
      sub.setName('create').setDescription('Create a category')
        .addStringOption((o) => o.setName('name').setDescription('Category name').setRequired(true).setMaxLength(100))
        .addBooleanOption((o) => o.setName('private').setDescription('Hide the category from @everyone')))
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
    .setDMPermission(false),
  category: 'channels',

  async execute(interaction) {
    const { guild, member } = interaction;
    if (!member.permissions.has(PermissionFlagsBits.ManageChannels)) {
      return deny(interaction, 'Permission denied', 'You need the **Manage Channels** permission.');
    }
    if (!guild.members.me.permissions.has(PermissionFlagsBits.ManageChannels)) {
      return deny(interaction, 'Missing bot permission', 'I need the **Manage Channels** permission.');
    }

    const name = interaction.options.getString('name');
    const isPrivate = interaction.options.getBoolean('private') ?? false;
    const overwrites = [];
    if (isPrivate) overwrites.push({ id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] });
    overwrites.push({ id: guild.members.me.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ManageChannels] });

    try {
      const category = await guild.channels.create({
        name,
        type: ChannelType.GuildCategory,
        permissionOverwrites: overwrites,
        reason: `Created by ${interaction.user.tag}`,
      });
      await logEvent(guild, 'channel_create', {
        title: 'Category Created',
        description: `Category **${category.name}** was created by <@${interaction.user.id}>.`,
        color: BRAND.success,
        actorId: interaction.user.id,
        channelId: category.id,
      });
      return interaction.reply({ embeds: [brandEmbed({ title: 'Category created', description: `**${category.name}** is ready.`, color: BRAND.success })], ephemeral: true });
    } catch (err) {
      return deny(interaction, 'Could not create category', err.message);
    }
  },
};
