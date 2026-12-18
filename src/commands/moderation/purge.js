import { SlashCommandBuilder, PermissionFlagsBits, ChannelType } from 'discord.js';
import { getSettings, createCase } from '../../core/db.js';
import { logModeration } from '../../core/logging.js';
import { brandEmbed, BRAND } from '../../core/embeds.js';
import { requireMod, requireBotPermission, deny } from '../../modules/moderation/commandHelpers.js';

const FOURTEEN_DAYS = 14 * 24 * 3600 * 1000;

export default {
  data: new SlashCommandBuilder()
    .setName('purge')
    .setDescription('Bulk delete recent messages in a channel')
    .addIntegerOption((o) => o.setName('amount').setDescription('Number of messages to delete (1–100)').setRequired(true).setMinValue(1).setMaxValue(100))
    .addUserOption((o) => o.setName('user').setDescription('Only delete messages from this user'))
    .addStringOption((o) => o.setName('contains').setDescription('Only delete messages containing this text').setMaxLength(100))
    .addChannelOption((o) => o.setName('channel').setDescription('Channel to purge (defaults to current)').addChannelTypes(ChannelType.GuildText))
    .setDMPermission(false),
  category: 'moderation',

  async execute(interaction) {
    const { guild } = interaction;
    const settings = await getSettings(guild.id);
    if (!(await requireMod(interaction, settings, PermissionFlagsBits.ManageMessages))) return;
    if (!(await requireBotPermission(interaction, PermissionFlagsBits.ManageMessages, 'Manage Messages'))) return;

    const amount = interaction.options.getInteger('amount');
    const user = interaction.options.getUser('user');
    const contains = interaction.options.getString('contains')?.toLowerCase() || null;
    const channel = interaction.options.getChannel('channel') ?? interaction.channel;

    if (!channel?.isTextBased?.() || channel.type === ChannelType.DM) {
      return deny(interaction, 'Invalid channel', 'I can only purge messages in a server text channel.');
    }
    if (!channel.permissionsFor(guild.members.me)?.has(PermissionFlagsBits.ManageMessages)) {
      return deny(interaction, 'Missing permission', `I don't have **Manage Messages** in ${channel}.`);
    }

    await interaction.deferReply({ ephemeral: true });

    let fetched;
    try {
      fetched = await channel.messages.fetch({ limit: Math.min(amount * 2, 100) });
    } catch (err) {
      return interaction.editReply({ embeds: [brandEmbed({ title: 'Fetch failed', description: err.message, color: BRAND.danger })] });
    }

    let messages = [...fetched.values()];
    if (user) messages = messages.filter((m) => m.author.id === user.id);
    if (contains) messages = messages.filter((m) => m.content?.toLowerCase().includes(contains));
    messages = messages.slice(0, amount);

    if (!messages.length) {
      return interaction.editReply({ embeds: [brandEmbed({ title: 'Nothing to delete', description: 'No messages matched your filters.', color: BRAND.neutral })] });
    }

    const recent = messages.filter((m) => Date.now() - m.createdTimestamp < FOURTEEN_DAYS);
    const old = messages.filter((m) => Date.now() - m.createdTimestamp >= FOURTEEN_DAYS);

    let deleted = 0;
    if (recent.length) {
      try {
        const result = await channel.bulkDelete(recent, true);
        deleted += result.size;
      } catch (err) {
        return interaction.editReply({ embeds: [brandEmbed({ title: 'Purge failed', description: err.message, color: BRAND.danger })] });
      }
    }
    // Messages older than 14 days cannot be bulk-deleted; remove individually.
    for (const msg of old) {
      try {
        await msg.delete();
        deleted += 1;
      } catch {
        /* ignore individual failures */
      }
    }

    const modCase = await createCase({
      guildId: guild.id,
      type: 'purge',
      targetId: user?.id ?? interaction.user.id,
      targetTag: user?.tag ?? null,
      moderatorId: interaction.user.id,
      moderatorTag: interaction.user.tag,
      reason: `Purged ${deleted} message(s) in #${channel.name}`,
      metadata: { channelId: channel.id, requested: amount, deleted, filterUser: user?.id ?? null, contains },
    });

    await logModeration(guild, {
      action: 'Purge',
      moderator: interaction.user,
      target: user ?? interaction.user,
      reason: `Deleted ${deleted} message(s) in <#${channel.id}>`,
      caseNumber: modCase.caseNumber,
      extraFields: [{ name: 'Channel', value: `<#${channel.id}>`, inline: true }],
    });

    await interaction.editReply({
      embeds: [
        brandEmbed({
          title: 'Messages Purged',
          description: `Deleted **${deleted}** message(s) in <#${channel.id}>.`,
          color: BRAND.success,
          fields: [{ name: 'Case', value: `#${modCase.caseNumber}`, inline: true }],
        }),
      ],
    });
  },
};
