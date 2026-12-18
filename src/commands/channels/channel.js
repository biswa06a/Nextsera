import { SlashCommandBuilder, PermissionFlagsBits, ChannelType } from 'discord.js';
import { getSettings, createCase } from '../../core/db.js';
import { brandEmbed, BRAND } from '../../core/embeds.js';
import { confirmAction } from '../../core/confirm.js';
import { deny } from '../../modules/moderation/commandHelpers.js';
import { parseDuration, formatDuration } from '../../core/utils.js';
import { logEvent } from '../../core/logging.js';

const TEXT_TYPES = [ChannelType.GuildText, ChannelType.GuildAnnouncement];
const ALL_MANAGEABLE = [ChannelType.GuildText, ChannelType.GuildVoice, ChannelType.GuildAnnouncement, ChannelType.GuildStageVoice, ChannelType.GuildForum];

export default {
  data: new SlashCommandBuilder()
    .setName('channel')
    .setDescription('Create, delete, rename, lock and configure channels')
    .addSubcommand((sub) =>
      sub.setName('create').setDescription('Create a text or voice channel')
        .addStringOption((o) => o.setName('name').setDescription('Channel name').setRequired(true).setMaxLength(100))
        .addStringOption((o) => o.setName('type').setDescription('Channel type').addChoices({ name: 'Text', value: 'text' }, { name: 'Voice', value: 'voice' }))
        .addChannelOption((o) => o.setName('category').setDescription('Category to place the channel in').addChannelTypes(ChannelType.GuildCategory))
        .addBooleanOption((o) => o.setName('private').setDescription('Hide the channel from @everyone'))
        .addStringOption((o) => o.setName('topic').setDescription('Channel topic (text only)').setMaxLength(1024)))
    .addSubcommand((sub) =>
      sub.setName('delete').setDescription('Delete a channel (requires confirmation)')
        .addChannelOption((o) => o.setName('channel').setDescription('Channel to delete').addChannelTypes(...ALL_MANAGEABLE).setRequired(true)))
    .addSubcommand((sub) =>
      sub.setName('rename').setDescription('Rename a channel')
        .addChannelOption((o) => o.setName('channel').setDescription('Channel to rename').addChannelTypes(...ALL_MANAGEABLE).setRequired(true))
        .addStringOption((o) => o.setName('name').setDescription('New name').setRequired(true).setMaxLength(100)))
    .addSubcommand((sub) =>
      sub.setName('lock').setDescription('Lock a channel (deny @everyone Send Messages)')
        .addChannelOption((o) => o.setName('channel').setDescription('Channel to lock').addChannelTypes(...TEXT_TYPES, ChannelType.GuildVoice).setRequired(true)))
    .addSubcommand((sub) =>
      sub.setName('unlock').setDescription('Unlock a channel')
        .addChannelOption((o) => o.setName('channel').setDescription('Channel to unlock').addChannelTypes(...TEXT_TYPES, ChannelType.GuildVoice).setRequired(true)))
    .addSubcommand((sub) =>
      sub.setName('slowmode').setDescription('Set slowmode for a text channel')
        .addChannelOption((o) => o.setName('channel').setDescription('Channel').addChannelTypes(...TEXT_TYPES).setRequired(true))
        .addStringOption((o) => o.setName('duration').setDescription('e.g. 5s, 1m, or 0 to disable').setRequired(true)))
    .addSubcommand((sub) =>
      sub.setName('clone').setDescription('Clone a channel with its permissions')
        .addChannelOption((o) => o.setName('channel').setDescription('Channel to clone').addChannelTypes(...ALL_MANAGEABLE).setRequired(true))
        .addStringOption((o) => o.setName('name').setDescription('Name for the clone').setMaxLength(100)))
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

    const settings = await getSettings(guild.id);
    const sub = interaction.options.getSubcommand();

    if (sub === 'create') {
      const name = interaction.options.getString('name');
      const typeInput = interaction.options.getString('type') || 'text';
      const category = interaction.options.getChannel('category');
      const isPrivate = interaction.options.getBoolean('private') ?? false;
      const topic = interaction.options.getString('topic');

      const type = typeInput === 'voice' ? ChannelType.GuildVoice : ChannelType.GuildText;
      const overwrites = [];
      if (isPrivate) overwrites.push({ id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] });
      overwrites.push({ id: guild.members.me.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ManageChannels, PermissionFlagsBits.SendMessages] });

      try {
        const channel = await guild.channels.create({
          name,
          type,
          parent: category?.id,
          topic: type === ChannelType.GuildText ? topic ?? undefined : undefined,
          permissionOverwrites: overwrites,
          reason: `Created by ${interaction.user.tag}`,
        });
        await logEvent(guild, 'channel_create', {
          title: 'Channel Created',
          description: `<#${channel.id}> was created by <@${interaction.user.id}>.`,
          color: BRAND.success,
          actorId: interaction.user.id,
          channelId: channel.id,
        });
        return interaction.reply({ embeds: [brandEmbed({ title: 'Channel created', description: `<#${channel.id}> is ready.`, color: BRAND.success })], ephemeral: true });
      } catch (err) {
        return deny(interaction, 'Could not create channel', err.message);
      }
    }

    if (sub === 'delete') {
      const channel = interaction.options.getChannel('channel');
      if (channel.id === interaction.channelId) {
        // Deleting the current channel would remove the confirmation UI — still allowed after confirm
      }
      const confirmed = await confirmAction(interaction, {
        title: 'Delete channel?',
        description: `This will permanently delete **#${channel.name}** and all of its messages.`,
        confirmLabel: 'Delete channel',
      });
      if (!confirmed) return;
      try {
        const channelName = channel.name;
        await channel.delete(`Deleted by ${interaction.user.tag}`);
        await logEvent(guild, 'channel_delete', {
          title: 'Channel Deleted',
          description: `**#${channelName}** was deleted by <@${interaction.user.id}>.`,
          color: BRAND.danger,
          actorId: interaction.user.id,
          channelId: channel.id,
        });
        await createCase({
          guildId: guild.id, type: 'channel_delete', targetId: channel.id, targetTag: `#${channelName}`,
          moderatorId: interaction.user.id, moderatorTag: interaction.user.tag, reason: 'Channel deleted',
        });
      } catch (err) {
        return interaction.followUp({ embeds: [brandEmbed({ title: 'Delete failed', description: err.message, color: BRAND.danger })], ephemeral: true });
      }
      return interaction.followUp({ embeds: [brandEmbed({ title: 'Channel deleted', color: BRAND.success })], ephemeral: true });
    }

    if (sub === 'rename') {
      const channel = interaction.options.getChannel('channel');
      const name = interaction.options.getString('name');
      try {
        await channel.setName(name, `Renamed by ${interaction.user.tag}`);
      } catch (err) {
        return deny(interaction, 'Rename failed', err.message);
      }
      return interaction.reply({ embeds: [brandEmbed({ title: 'Channel renamed', description: `Renamed to **${name}**.`, color: BRAND.success })], ephemeral: true });
    }

    if (sub === 'lock' || sub === 'unlock') {
      const channel = interaction.options.getChannel('channel');
      try {
        await channel.permissionOverwrites.edit(
          guild.roles.everyone,
          { SendMessages: sub === 'lock' ? false : null },
          { reason: `${sub === 'lock' ? 'Locked' : 'Unlocked'} by ${interaction.user.tag}` },
        );
      } catch (err) {
        return deny(interaction, 'Action failed', err.message);
      }
      return interaction.reply({
        embeds: [brandEmbed({ title: sub === 'lock' ? 'Channel locked' : 'Channel unlocked', description: `<#${channel.id}> has been ${sub === 'lock' ? 'locked' : 'unlocked'}.`, color: sub === 'lock' ? BRAND.warning : BRAND.success })],
        ephemeral: true,
      });
    }

    if (sub === 'slowmode') {
      const channel = interaction.options.getChannel('channel');
      const input = interaction.options.getString('duration').trim();
      let seconds = 0;
      if (input !== '0' && input !== 'off') {
        seconds = parseDuration(input);
        if (!seconds) return deny(interaction, 'Invalid duration', 'Use a format like `5s`, `1m`, or `0` to disable.');
        if (seconds > 21600) return deny(interaction, 'Duration too long', 'Maximum slowmode is 6 hours.');
      }
      try {
        await channel.setRateLimitPerUser(seconds, `Slowmode by ${interaction.user.tag}`);
      } catch (err) {
        return deny(interaction, 'Slowmode failed', err.message);
      }
      return interaction.reply({
        embeds: [brandEmbed({ title: 'Slowmode updated', description: seconds ? `Slowmode in <#${channel.id}> set to **${formatDuration(seconds)}**.` : `Slowmode disabled in <#${channel.id}>.`, color: BRAND.success })],
        ephemeral: true,
      });
    }

    if (sub === 'clone') {
      const source = interaction.options.getChannel('channel');
      const name = interaction.options.getString('name') || `${source.name}-clone`;
      try {
        const clone = await source.clone({ name, reason: `Cloned by ${interaction.user.tag}` });
        await logEvent(guild, 'channel_create', {
          title: 'Channel Cloned',
          description: `<#${clone.id}> was cloned from <#${source.id}> by <@${interaction.user.id}>.`,
          color: BRAND.success,
          actorId: interaction.user.id,
          channelId: clone.id,
        });
        return interaction.reply({ embeds: [brandEmbed({ title: 'Channel cloned', description: `Created <#${clone.id}>.`, color: BRAND.success })], ephemeral: true });
      } catch (err) {
        return deny(interaction, 'Clone failed', err.message);
      }
    }
  },
};
