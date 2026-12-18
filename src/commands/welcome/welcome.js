import { SlashCommandBuilder, PermissionFlagsBits, ChannelType } from 'discord.js';
import { getSettings, updateSettings, prisma } from '../../core/db.js';
import { brandEmbed, BRAND } from '../../core/embeds.js';
import { buildMessagePayload } from '../../modules/welcome/service.js';
import { deny } from '../../modules/moderation/commandHelpers.js';

function fakeMember(interaction) {
  return {
    id: interaction.user.id,
    user: interaction.user,
    guild: interaction.guild,
  };
}

export default {
  data: new SlashCommandBuilder()
    .setName('welcome')
    .setDescription('Configure welcome messages, goodbye messages and welcome DMs')
    .addSubcommand((sub) =>
      sub.setName('setup').setDescription('Set up the welcome system')
        .addChannelOption((o) => o.setName('channel').setDescription('Channel for welcome messages').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement).setRequired(true))
        .addStringOption((o) => o.setName('message').setDescription('Welcome text. Placeholders: {user} {username} {server} {memberCount}').setMaxLength(2000))
        .addStringOption((o) => o.setName('title').setDescription('Optional embed title').setMaxLength(256))
        .addStringOption((o) => o.setName('description').setDescription('Optional embed description').setMaxLength(2000))
        .addStringOption((o) => o.setName('color').setDescription('Embed color as hex, e.g. #8b5cf6'))
        .addStringOption((o) => o.setName('image').setDescription('Embed image URL'))
        .addStringOption((o) => o.setName('thumbnail').setDescription('Embed thumbnail URL'))
        .addBooleanOption((o) => o.setName('mention').setDescription('Mention the new member in the message'))
        .addBooleanOption((o) => o.setName('dm_enabled').setDescription('Send a welcome DM'))
        .addStringOption((o) => o.setName('dm_message').setDescription('Welcome DM text').setMaxLength(2000))
        .addBooleanOption((o) => o.setName('goodbye_enabled').setDescription('Enable goodbye messages'))
        .addChannelOption((o) => o.setName('goodbye_channel').setDescription('Channel for goodbye messages').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement))
        .addStringOption((o) => o.setName('goodbye_message').setDescription('Goodbye text').setMaxLength(2000)))
    .addSubcommand((sub) => sub.setName('preview').setDescription('Preview the current welcome message'))
    .addSubcommand((sub) => sub.setName('enable').setDescription('Enable welcome messages'))
    .addSubcommand((sub) => sub.setName('disable').setDescription('Disable welcome messages'))
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .setDMPermission(false),
  category: 'welcome',

  async execute(interaction) {
    const { guild, member } = interaction;
    if (!member.permissions.has(PermissionFlagsBits.ManageGuild)) {
      return deny(interaction, 'Permission denied', 'You need the **Manage Server** permission to configure welcome messages.');
    }
    const sub = interaction.options.getSubcommand();

    if (sub === 'preview') {
      const cfg = await prisma.welcomeConfiguration.findUnique({ where: { guildId: guild.id } });
      if (!cfg) return deny(interaction, 'Not configured', 'Run `/welcome setup` first.');
      const payload = buildMessagePayload({
        message: cfg.welcomeMessage,
        embed: cfg.welcomeEmbed,
        mentionMember: cfg.mentionMember,
        member: fakeMember(interaction),
      });
      return interaction.reply({ content: '**Welcome message preview:**', embeds: payload.embeds, ephemeral: true });
    }

    if (sub === 'enable' || sub === 'disable') {
      await updateSettings(guild.id, {});
      const cfg = await prisma.welcomeConfiguration.upsert({
        where: { guildId: guild.id },
        update: { welcomeEnabled: sub === 'enable' },
        create: { guildId: guild.id, welcomeEnabled: sub === 'enable' },
      });
      if (sub === 'enable' && !cfg.welcomeChannelId) {
        return deny(interaction, 'No channel configured', 'Set a welcome channel with `/welcome setup channel:#channel` first.');
      }
      return interaction.reply({
        embeds: [brandEmbed({ title: sub === 'enable' ? 'Welcome messages enabled' : 'Welcome messages disabled', color: sub === 'enable' ? BRAND.success : BRAND.neutral })],
        ephemeral: true,
      });
    }

    // setup
    const channel = interaction.options.getChannel('channel');
    const existing = await prisma.welcomeConfiguration.findUnique({ where: { guildId: guild.id } });
    const embed = { ...(existing?.welcomeEmbed || {}) };

    const title = interaction.options.getString('title');
    const description = interaction.options.getString('description');
    const color = interaction.options.getString('color');
    const image = interaction.options.getString('image');
    const thumbnail = interaction.options.getString('thumbnail');
    if (title !== null) embed.title = title;
    if (description !== null) embed.description = description;
    if (color !== null) {
      if (!/^#?[0-9a-fA-F]{6}$/.test(color)) return deny(interaction, 'Invalid color', 'Use a hex color like `#8b5cf6`.');
      embed.color = color;
    }
    if (image !== null) embed.image = image;
    if (thumbnail !== null) embed.thumbnail = thumbnail;

    const data = {
      welcomeChannelId: channel.id,
      welcomeEnabled: true,
      welcomeEmbed: embed,
    };
    const message = interaction.options.getString('message');
    const mention = interaction.options.getBoolean('mention');
    const dmEnabled = interaction.options.getBoolean('dm_enabled');
    const dmMessage = interaction.options.getString('dm_message');
    const goodbyeEnabled = interaction.options.getBoolean('goodbye_enabled');
    const goodbyeChannel = interaction.options.getChannel('goodbye_channel');
    const goodbyeMessage = interaction.options.getString('goodbye_message');
    if (message !== null) data.welcomeMessage = message;
    if (mention !== null) data.mentionMember = mention;
    if (dmEnabled !== null) data.dmEnabled = dmEnabled;
    if (dmMessage !== null) data.dmMessage = dmMessage;
    if (goodbyeEnabled !== null) data.goodbyeEnabled = goodbyeEnabled;
    if (goodbyeChannel) data.goodbyeChannelId = goodbyeChannel.id;
    if (goodbyeMessage !== null) data.goodbyeMessage = goodbyeMessage;

    await updateSettings(guild.id, {});
    await prisma.welcomeConfiguration.upsert({
      where: { guildId: guild.id },
      update: data,
      create: { guildId: guild.id, ...data },
    });

    return interaction.reply({
      embeds: [
        brandEmbed({
          title: 'Welcome system updated',
          description: `Welcome messages will be sent to <#${channel.id}>.`,
          color: BRAND.success,
          fields: [
            { name: 'Welcome', value: 'Enabled', inline: true },
            { name: 'DM', value: dmEnabled ? 'Enabled' : 'Disabled', inline: true },
            { name: 'Goodbye', value: goodbyeEnabled ? 'Enabled' : 'Disabled', inline: true },
          ],
        }),
      ],
      ephemeral: true,
    });
  },
};
