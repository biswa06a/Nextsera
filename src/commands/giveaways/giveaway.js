import { SlashCommandBuilder, PermissionFlagsBits, ChannelType } from 'discord.js';
import { prisma } from '../../core/db.js';
import { brandEmbed, successEmbed, errorEmbed, BRAND } from '../../core/embeds.js';
import { parseDuration, formatDuration, truncate } from '../../core/utils.js';
import { deny } from '../../modules/moderation/commandHelpers.js';
import {
  createGiveaway,
  endGiveaway,
  rerollGiveaway,
  editGiveawayMessage,
} from '../../modules/giveaways/service.js';

const MAX_DURATION = 60 * 24 * 60 * 60; // 60 days

function parseRoleIds(input) {
  if (!input) return [];
  const ids = [...String(input).matchAll(/\d{17,20}/g)].map((m) => m[0]);
  return [...new Set(ids)];
}

function statusColor(status) {
  if (status === 'active') return BRAND.color;
  if (status === 'ended') return BRAND.success;
  return BRAND.neutral;
}

export default {
  data: new SlashCommandBuilder()
    .setName('giveaway')
    .setDescription('Create and manage giveaways')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageEvents)
    .setDMPermission(false)
    .addSubcommand((sub) =>
      sub
        .setName('create')
        .setDescription('Start a new giveaway')
        .addStringOption((o) => o.setName('prize').setDescription('What are you giving away?').setRequired(true).setMaxLength(200))
        .addStringOption((o) => o.setName('duration').setDescription('Duration, e.g. 1h, 2d, 30m').setRequired(true))
        .addIntegerOption((o) => o.setName('winners').setDescription('Number of winners (default 1)').setMinValue(1).setMaxValue(50))
        .addChannelOption((o) => o.setName('channel').setDescription('Channel to post in (default: current)').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement))
        .addStringOption((o) => o.setName('description').setDescription('Extra description shown in the embed').setMaxLength(1000))
        .addStringOption((o) => o.setName('required_roles').setDescription('Role IDs/mentions members must have (any one)'))
        .addStringOption((o) => o.setName('excluded_roles').setDescription('Role IDs/mentions that cannot enter'))
        .addIntegerOption((o) => o.setName('min_account_age').setDescription('Minimum account age in days').setMinValue(0).setMaxValue(3650)),
    )
    .addSubcommand((sub) =>
      sub
        .setName('end')
        .setDescription('End an active giveaway early')
        .addStringOption((o) => o.setName('id').setDescription('Giveaway ID (default: latest active in this channel)')),
    )
    .addSubcommand((sub) =>
      sub
        .setName('reroll')
        .setDescription('Reroll winners for an ended giveaway')
        .addStringOption((o) => o.setName('id').setDescription('Giveaway ID').setRequired(true))
        .addIntegerOption((o) => o.setName('winners').setDescription('How many new winners to pick (default: original count)').setMinValue(1).setMaxValue(50)),
    )
    .addSubcommand((sub) =>
      sub
        .setName('list')
        .setDescription('List giveaways in this server')
        .addStringOption((o) =>
          o
            .setName('status')
            .setDescription('Filter by status')
            .addChoices(
              { name: 'Active', value: 'active' },
              { name: 'Ended', value: 'ended' },
              { name: 'Cancelled', value: 'cancelled' },
              { name: 'All', value: 'all' },
            ),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('edit')
        .setDescription('Edit an active giveaway')
        .addStringOption((o) => o.setName('id').setDescription('Giveaway ID').setRequired(true))
        .addStringOption((o) => o.setName('prize').setDescription('New prize').setMaxLength(200))
        .addStringOption((o) => o.setName('description').setDescription('New description').setMaxLength(1000))
        .addStringOption((o) => o.setName('duration').setDescription('New total duration from now, e.g. 2h'))
        .addIntegerOption((o) => o.setName('winners').setDescription('New winner count').setMinValue(1).setMaxValue(50))
        .addStringOption((o) => o.setName('required_roles').setDescription('New required roles (any one); "none" to clear'))
        .addStringOption((o) => o.setName('excluded_roles').setDescription('New excluded roles; "none" to clear'))
        .addIntegerOption((o) => o.setName('min_account_age').setDescription('New minimum account age in days').setMinValue(0).setMaxValue(3650)),
    ),
  category: 'giveaways',

  async execute(interaction) {
    const { guild, member } = interaction;
    if (!member.permissions.has(PermissionFlagsBits.ManageEvents) && !member.permissions.has(PermissionFlagsBits.ManageGuild)) {
      return deny(interaction, 'Permission denied', 'You need the **Manage Events** or **Manage Server** permission to manage giveaways.');
    }

    const sub = interaction.options.getSubcommand();
    if (sub === 'create') return handleCreate(interaction);
    if (sub === 'end') return handleEnd(interaction);
    if (sub === 'reroll') return handleReroll(interaction);
    if (sub === 'list') return handleList(interaction);
    if (sub === 'edit') return handleEdit(interaction);
    return deny(interaction, 'Unknown action', 'That giveaway action is not supported.');
  },
};

async function handleCreate(interaction) {
  const { guild, member } = interaction;
  const prize = interaction.options.getString('prize');
  const durationInput = interaction.options.getString('duration');
  const durationSeconds = parseDuration(durationInput);
  if (!durationSeconds) {
    return deny(interaction, 'Invalid duration', 'Use a duration such as `30m`, `2h`, `1d`, or `1d12h`.');
  }
  if (durationSeconds > MAX_DURATION) {
    return deny(interaction, 'Duration too long', 'Giveaways can run for at most 60 days.');
  }

  const channel = interaction.options.getChannel('channel') ?? interaction.channel;
  if (!channel?.isTextBased?.()) {
    return deny(interaction, 'Invalid channel', 'Giveaways must be posted in a text channel.');
  }
  const me = guild.members.me;
  if (!channel.permissionsFor(me)?.has(['SendMessages', 'EmbedLinks'])) {
    return deny(interaction, 'Missing channel permission', `I need **Send Messages** and **Embed Links** in <#${channel.id}>.`);
  }

  const winnerCount = interaction.options.getInteger('winners') ?? 1;
  const description = interaction.options.getString('description');
  const requiredRoleIds = parseRoleIds(interaction.options.getString('required_roles'));
  const excludedRoleIds = parseRoleIds(interaction.options.getString('excluded_roles'));
  const minAccountAgeDays = interaction.options.getInteger('min_account_age') ?? 0;

  await interaction.deferReply({ ephemeral: true });
  try {
    const giveaway = await createGiveaway({
      guild,
      channel,
      prize,
      description,
      winnerCount,
      durationSeconds,
      requiredRoleIds,
      excludedRoleIds,
      minAccountAgeDays,
      hostedBy: member.id,
    });

    return interaction.editReply({
      embeds: [
        successEmbed(
          'Giveaway started',
          `**${prize}** is live in <#${channel.id}> and ends in **${formatDuration(durationSeconds)}**.\nGiveaway ID: \`${giveaway.id}\``,
        ),
      ],
    });
  } catch (err) {
    return interaction.editReply({ embeds: [errorEmbed('Could not create giveaway', truncate(err.message, 500))] });
  }
}

async function handleEnd(interaction) {
  const { guild } = interaction;
  const id = interaction.options.getString('id');

  let giveaway;
  if (id) {
    giveaway = await prisma.giveaway.findFirst({ where: { id, guildId: guild.id } });
  } else {
    giveaway = await prisma.giveaway.findFirst({
      where: { guildId: guild.id, status: 'active', channelId: interaction.channelId },
      orderBy: { endsAt: 'asc' },
    });
  }
  if (!giveaway) return deny(interaction, 'Giveaway not found', 'No matching active giveaway was found.');
  if (giveaway.status !== 'active') return deny(interaction, 'Not active', 'That giveaway has already ended.');

  await interaction.deferReply({ ephemeral: true });
  const result = await endGiveaway(interaction.client, giveaway);
  if (!result.ok) return interaction.editReply({ embeds: [errorEmbed('Could not end giveaway', result.reason)] });

  const winnerText = result.winners.length
    ? result.winners.map((wid) => `<@${wid}>`).join(', ')
    : 'No valid entries';
  return interaction.editReply({
    embeds: [successEmbed('Giveaway ended', `**${giveaway.prize}** ended. Winners: ${winnerText}`)],
  });
}

async function handleReroll(interaction) {
  const { guild } = interaction;
  const id = interaction.options.getString('id');
  const count = interaction.options.getInteger('winners');

  const giveaway = await prisma.giveaway.findFirst({ where: { id, guildId: guild.id } });
  if (!giveaway) return deny(interaction, 'Giveaway not found', 'No giveaway with that ID exists in this server.');
  if (giveaway.status !== 'ended') return deny(interaction, 'Not ended', 'Only ended giveaways can be rerolled.');

  await interaction.deferReply({ ephemeral: true });
  const result = await rerollGiveaway(interaction.client, giveaway, { count });
  if (!result.ok) return interaction.editReply({ embeds: [errorEmbed('Could not reroll', result.reason)] });

  return interaction.editReply({
    embeds: [successEmbed('Giveaway rerolled', `New winners: ${result.winners.map((wid) => `<@${wid}>`).join(', ')}`)],
  });
}

async function handleList(interaction) {
  const { guild } = interaction;
  const status = interaction.options.getString('status') ?? 'all';
  const where = { guildId: guild.id };
  if (status !== 'all') where.status = status;

  const giveaways = await prisma.giveaway.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    take: 15,
  });

  if (!giveaways.length) {
    return interaction.reply({ embeds: [brandEmbed({ title: 'Giveaways', description: 'No giveaways found for that filter.', color: BRAND.neutral })], ephemeral: true });
  }

  const lines = giveaways.map((g) => {
    const icon = g.status === 'active' ? '🟢' : g.status === 'ended' ? '✅' : '⚪';
    const when =
      g.status === 'active'
        ? `ends <t:${Math.floor(g.endsAt.getTime() / 1000)}:R>`
        : g.endedAt
          ? `ended <t:${Math.floor(g.endedAt.getTime() / 1000)}:R>`
          : g.status;
    const winners = g.status === 'ended' && g.winners?.length ? ` • winners: ${g.winners.map((wid) => `<@${wid}>`).join(', ')}` : '';
    return `${icon} **${truncate(g.prize, 60)}** — \`${g.id}\` • ${g.entryCount} entries • ${when}${winners}`;
  });

  return interaction.reply({
    embeds: [
      brandEmbed({
        title: 'Giveaways',
        description: truncate(lines.join('\n'), 4096),
        color: status === 'active' ? BRAND.color : BRAND.neutral,
        footer: "NEXT'S ERA • Giveaways",
      }),
    ],
    ephemeral: true,
  });
}

async function handleEdit(interaction) {
  const { guild } = interaction;
  const id = interaction.options.getString('id');
  const giveaway = await prisma.giveaway.findFirst({ where: { id, guildId: guild.id } });
  if (!giveaway) return deny(interaction, 'Giveaway not found', 'No giveaway with that ID exists in this server.');
  if (giveaway.status !== 'active') return deny(interaction, 'Not active', 'Only active giveaways can be edited.');

  const data = {};
  const prize = interaction.options.getString('prize');
  const description = interaction.options.getString('description');
  const durationInput = interaction.options.getString('duration');
  const winners = interaction.options.getInteger('winners');
  const requiredInput = interaction.options.getString('required_roles');
  const excludedInput = interaction.options.getString('excluded_roles');
  const minAge = interaction.options.getInteger('min_account_age');

  if (prize !== null) data.prize = prize;
  if (description !== null) data.description = description;
  if (winners !== null) data.winnerCount = winners;
  if (minAge !== null) data.minAccountAgeDays = minAge;
  if (requiredInput !== null) data.requiredRoleIds = requiredInput.toLowerCase() === 'none' ? [] : parseRoleIds(requiredInput);
  if (excludedInput !== null) data.excludedRoleIds = excludedInput.toLowerCase() === 'none' ? [] : parseRoleIds(excludedInput);

  if (durationInput !== null) {
    const seconds = parseDuration(durationInput);
    if (!seconds) return deny(interaction, 'Invalid duration', 'Use a duration such as `30m`, `2h`, or `1d`.');
    if (seconds > MAX_DURATION) return deny(interaction, 'Duration too long', 'Giveaways can run for at most 60 days.');
    data.endsAt = new Date(Date.now() + seconds * 1000);
  }

  if (!Object.keys(data).length) {
    return deny(interaction, 'Nothing to update', 'Provide at least one field to change.');
  }

  await interaction.deferReply({ ephemeral: true });
  const updated = await prisma.giveaway.update({ where: { id: giveaway.id }, data });
  await editGiveawayMessage(interaction.client, updated);

  const changed = Object.keys(data)
    .map((k) => `• ${k}`)
    .join('\n');
  return interaction.editReply({
    embeds: [successEmbed('Giveaway updated', `Updated **${updated.prize}**.\n${changed}`)],
  });
}
