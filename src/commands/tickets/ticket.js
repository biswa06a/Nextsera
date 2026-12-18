import {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  AttachmentBuilder,
} from 'discord.js';
import { brandEmbed, successEmbed, errorEmbed, BRAND } from '../../core/embeds.js';
import { deny } from '../../modules/moderation/commandHelpers.js';
import {
  getTicketConfig,
  updateTicketConfig,
  buildPanelPayload,
  isTicketStaff,
  getTicketByChannel,
  closeTicket,
  reopenTicket,
  claimTicket,
  refreshTranscript,
} from '../../modules/tickets/service.js';
import { createLogger } from '../../logger.js';

const log = createLogger('tickets:command');

function slugify(input) {
  return String(input)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32) || 'category';
}

export default {
  data: new SlashCommandBuilder()
    .setName('ticket')
    .setDescription('Configure and manage the support ticket system')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
    .setDMPermission(false)
    .addSubcommand((sub) =>
      sub
        .setName('setup')
        .setDescription('Configure ticket settings')
        .addChannelOption((o) => o.setName('category').setDescription('Default category where ticket channels are created').addChannelTypes(ChannelType.GuildCategory))
        .addChannelOption((o) => o.setName('log_channel').setDescription('Channel to receive ticket transcripts').addChannelTypes(ChannelType.GuildText))
        .addStringOption((o) => o.setName('staff_roles').setDescription('Staff role IDs/mentions (comma or space separated)'))
        .addStringOption((o) => o.setName('panel_title').setDescription('Title of the ticket panel').setMaxLength(256))
        .addStringOption((o) => o.setName('panel_description').setDescription('Description of the ticket panel').setMaxLength(2000))
        .addStringOption((o) => o.setName('open_message').setDescription('Message shown inside new tickets (supports {user}, {username}, {server})').setMaxLength(2000)),
    )
    .addSubcommand((sub) =>
      sub
        .setName('panel')
        .setDescription('Post or refresh the ticket panel')
        .addChannelOption((o) => o.setName('channel').setDescription('Channel to post the panel in').addChannelTypes(ChannelType.GuildText)),
    )
    .addSubcommandGroup((group) =>
      group
        .setName('category')
        .setDescription('Manage ticket categories')
        .addSubcommand((sub) =>
          sub
            .setName('add')
            .setDescription('Add a ticket category')
            .addStringOption((o) => o.setName('label').setDescription('Category label').setRequired(true).setMaxLength(80))
            .addStringOption((o) => o.setName('emoji').setDescription('Emoji shown on the option').setMaxLength(64))
            .addStringOption((o) => o.setName('description').setDescription('Short description').setMaxLength(100))
            .addChannelOption((o) => o.setName('category').setDescription('Discord category for this ticket type').addChannelTypes(ChannelType.GuildCategory)),
        )
        .addSubcommand((sub) =>
          sub
            .setName('remove')
            .setDescription('Remove a ticket category')
            .addStringOption((o) => o.setName('id').setDescription('Category ID (see /ticket category list)').setRequired(true)),
        )
        .addSubcommand((sub) => sub.setName('list').setDescription('List ticket categories')),
    )
    .addSubcommand((sub) =>
      sub
        .setName('close')
        .setDescription('Close the ticket in this channel')
        .addStringOption((o) => o.setName('reason').setDescription('Reason for closing').setMaxLength(500)),
    )
    .addSubcommand((sub) => sub.setName('reopen').setDescription('Reopen a closed ticket in this channel'))
    .addSubcommand((sub) => sub.setName('claim').setDescription('Claim the ticket in this channel'))
    .addSubcommand((sub) => sub.setName('transcript').setDescription('Generate a transcript of the ticket in this channel')),
  category: 'tickets',

  async execute(interaction) {
    const { guild, member } = interaction;
    const group = interaction.options.getSubcommandGroup(false);
    const sub = interaction.options.getSubcommand();

    if (group === 'category') {
      if (!member.permissions.has(PermissionFlagsBits.ManageChannels)) {
        return deny(interaction, 'Permission denied', 'You need the **Manage Channels** permission to manage ticket categories.');
      }
      if (sub === 'add') return categoryAdd(interaction);
      if (sub === 'remove') return categoryRemove(interaction);
      if (sub === 'list') return categoryList(interaction);
    }

    if (sub === 'setup') {
      if (!member.permissions.has(PermissionFlagsBits.ManageChannels)) {
        return deny(interaction, 'Permission denied', 'You need the **Manage Channels** permission to configure tickets.');
      }
      return ticketSetup(interaction);
    }

    if (sub === 'panel') {
      if (!member.permissions.has(PermissionFlagsBits.ManageChannels)) {
        return deny(interaction, 'Permission denied', 'You need the **Manage Channels** permission to post the ticket panel.');
      }
      return ticketPanel(interaction);
    }

    // Channel-scoped actions
    if (sub === 'close') return ticketClose(interaction);
    if (sub === 'reopen') return ticketReopen(interaction);
    if (sub === 'claim') return ticketClaim(interaction);
    if (sub === 'transcript') return ticketTranscript(interaction);
    return deny(interaction, 'Unknown action', 'That ticket action is not supported.');
  },
};

function parseRoleIds(input) {
  if (!input) return [];
  return [...new Set([...String(input).matchAll(/\d{17,20}/g)].map((m) => m[0]))];
}

async function ticketSetup(interaction) {
  const { guild } = interaction;
  const category = interaction.options.getChannel('category');
  const logChannel = interaction.options.getChannel('log_channel');
  const staffRolesInput = interaction.options.getString('staff_roles');
  const panelTitle = interaction.options.getString('panel_title');
  const panelDescription = interaction.options.getString('panel_description');
  const openMessage = interaction.options.getString('open_message');

  const data = {};
  if (category) data.categoryId = category.id;
  if (logChannel) data.logChannelId = logChannel.id;
  if (staffRolesInput !== null) data.staffRoleIds = parseRoleIds(staffRolesInput);
  if (panelTitle !== null) data.panelTitle = panelTitle;
  if (panelDescription !== null) data.panelDescription = panelDescription;
  if (openMessage !== null) data.openMessage = openMessage;

  if (!Object.keys(data).length) {
    return deny(interaction, 'Nothing to update', 'Provide at least one option to change.');
  }

  await interaction.deferReply({ ephemeral: true });
  const config = await updateTicketConfig(guild.id, data);

  const fields = [
    { name: 'Category', value: config.categoryId ? `<#${config.categoryId}>` : 'Not set', inline: true },
    { name: 'Log channel', value: config.logChannelId ? `<#${config.logChannelId}>` : 'Not set', inline: true },
    { name: 'Staff roles', value: config.staffRoleIds?.length ? config.staffRoleIds.map((id) => `<@&${id}>`).join(', ') : 'None', inline: true },
    { name: 'Panel title', value: config.panelTitle || 'Support Tickets', inline: true },
  ];

  return interaction.editReply({
    embeds: [brandEmbed({ title: 'Ticket settings updated', description: 'Configuration saved.', color: BRAND.success, fields })],
  });
}

async function ticketPanel(interaction) {
  const { guild } = interaction;
  const channel = interaction.options.getChannel('channel') ?? interaction.channel;
  if (!channel?.isTextBased?.()) {
    return deny(interaction, 'Invalid channel', 'The ticket panel must be posted in a text channel.');
  }
  if (!channel.permissionsFor(guild.members.me)?.has(['SendMessages', 'EmbedLinks'])) {
    return deny(interaction, 'Missing permission', `I need **Send Messages** and **Embed Links** in <#${channel.id}>.`);
  }

  await interaction.deferReply({ ephemeral: true });
  const config = await getTicketConfig(guild.id);
  const payload = buildPanelPayload(config);

  // Remove the previous panel message if it exists and is in a different/same channel.
  if (config.panelMessageId) {
    const oldChannel = config.panelChannelId
      ? guild.channels.cache.get(config.panelChannelId) ?? (await guild.channels.fetch(config.panelChannelId).catch(() => null))
      : null;
    if (oldChannel?.isTextBased?.()) {
      const oldMsg = await oldChannel.messages.fetch(config.panelMessageId).catch(() => null);
      if (oldMsg) await oldMsg.delete().catch(() => {});
    }
  }

  const message = await channel.send(payload).catch((err) => ({ error: err }));
  if (message.error) {
    return interaction.editReply({ embeds: [errorEmbed('Could not post panel', message.error.message)] });
  }

  await updateTicketConfig(guild.id, { panelChannelId: channel.id, panelMessageId: message.id });

  return interaction.editReply({
    embeds: [successEmbed('Ticket panel posted', `Panel posted in <#${channel.id}>.`)],
  });
}

async function categoryAdd(interaction) {
  const { guild } = interaction;
  const label = interaction.options.getString('label');
  const emoji = interaction.options.getString('emoji');
  const description = interaction.options.getString('description');
  const categoryChannel = interaction.options.getChannel('category');

  const config = await getTicketConfig(guild.id);
  const categories = Array.isArray(config.categories) ? [...config.categories] : [];
  if (categories.length >= 25) {
    return deny(interaction, 'Too many categories', 'Discord allows at most 25 dropdown options.');
  }

  let id = slugify(label);
  let suffix = 1;
  while (categories.some((c) => c.id === id)) {
    id = `${slugify(label)}-${suffix}`;
    suffix += 1;
  }

  categories.push({
    id,
    label,
    emoji: emoji || null,
    description: description || null,
    categoryId: categoryChannel?.id ?? null,
  });

  await updateTicketConfig(guild.id, { categories });

  return interaction.reply({
    embeds: [successEmbed('Category added', `Added **${label}** with ID \`${id}\`. Re-run \`/ticket panel\` to refresh the panel.`)],
    ephemeral: true,
  });
}

async function categoryRemove(interaction) {
  const { guild } = interaction;
  const id = interaction.options.getString('id');
  const config = await getTicketConfig(guild.id);
  const categories = Array.isArray(config.categories) ? config.categories : [];
  const next = categories.filter((c) => c.id !== id);
  if (next.length === categories.length) {
    return deny(interaction, 'Category not found', `No ticket category with ID \`${id}\`.`);
  }
  await updateTicketConfig(guild.id, { categories: next });
  return interaction.reply({
    embeds: [successEmbed('Category removed', `Removed category \`${id}\`. Re-run \`/ticket panel\` to refresh the panel.`)],
    ephemeral: true,
  });
}

async function categoryList(interaction) {
  const { guild } = interaction;
  const config = await getTicketConfig(guild.id);
  const categories = Array.isArray(config.categories) ? config.categories : [];
  if (!categories.length) {
    return interaction.reply({ embeds: [brandEmbed({ title: 'Ticket Categories', description: 'No categories configured. Tickets will use the default button.', color: BRAND.neutral })], ephemeral: true });
  }
  const lines = categories.map((c) => `• \`${c.id}\` — ${c.emoji ? `${c.emoji} ` : ''}**${c.label}**${c.categoryId ? ` → <#${c.categoryId}>` : ''}`);
  return interaction.reply({
    embeds: [brandEmbed({ title: 'Ticket Categories', description: lines.join('\n'), color: BRAND.color, footer: "NEXT'S ERA • Tickets" })],
    ephemeral: true,
  });
}

async function ticketClose(interaction) {
  const { guild, member, channel } = interaction;
  const ticket = await getTicketByChannel(channel.id);
  if (!ticket || ticket.guildId !== guild.id) {
    return deny(interaction, 'Not a ticket channel', 'This channel is not linked to a ticket.');
  }
  const config = await getTicketConfig(guild.id);
  if (!isTicketStaff(member, config) && ticket.userId !== member.id) {
    return deny(interaction, 'Permission denied', 'Only ticket staff or the ticket owner can close this ticket.');
  }
  const reason = interaction.options.getString('reason');

  await interaction.deferReply();
  const result = await closeTicket({ ticket, guild, closedBy: member.id, channel, reason, config });
  if (!result.ok) return interaction.editReply({ embeds: [errorEmbed('Could not close', result.reason)] });
  return interaction.editReply({ embeds: [successEmbed('Ticket closed', `Ticket #${ticket.ticketNumber} has been closed.`)] });
}

async function ticketReopen(interaction) {
  const { guild, member, channel } = interaction;
  const ticket = await getTicketByChannel(channel.id);
  if (!ticket || ticket.guildId !== guild.id) {
    return deny(interaction, 'Not a ticket channel', 'This channel is not linked to a ticket.');
  }
  const config = await getTicketConfig(guild.id);
  if (!isTicketStaff(member, config)) {
    return deny(interaction, 'Permission denied', 'Only ticket staff can reopen tickets.');
  }
  const result = await reopenTicket(ticket, { reopenedBy: member.id, guild });
  if (!result.ok) return deny(interaction, 'Could not reopen', result.reason);
  return interaction.reply({ embeds: [successEmbed('Ticket reopened', `Ticket #${ticket.ticketNumber} is open again.`)] });
}

async function ticketClaim(interaction) {
  const { guild, member, channel } = interaction;
  const ticket = await getTicketByChannel(channel.id);
  if (!ticket || ticket.guildId !== guild.id) {
    return deny(interaction, 'Not a ticket channel', 'This channel is not linked to a ticket.');
  }
  const config = await getTicketConfig(guild.id);
  if (!isTicketStaff(member, config)) {
    return deny(interaction, 'Permission denied', 'Only ticket staff can claim tickets.');
  }
  const result = await claimTicket(ticket, member);
  if (!result.ok) return deny(interaction, 'Could not claim', result.reason);
  return interaction.reply({ embeds: [successEmbed('Ticket claimed', `Ticket #${ticket.ticketNumber} is now claimed by <@${member.id}>.`)] });
}

async function ticketTranscript(interaction) {
  const { guild, member, channel } = interaction;
  const ticket = await getTicketByChannel(channel.id);
  if (!ticket || ticket.guildId !== guild.id) {
    return deny(interaction, 'Not a ticket channel', 'This channel is not linked to a ticket.');
  }
  const config = await getTicketConfig(guild.id);
  if (!isTicketStaff(member, config) && ticket.userId !== member.id) {
    return deny(interaction, 'Permission denied', 'Only ticket staff or the ticket owner can generate a transcript.');
  }

  await interaction.deferReply({ ephemeral: true });
  try {
    const result = await refreshTranscript({ ticket, guild, channel });
    if (!result.ok) return interaction.editReply({ embeds: [errorEmbed('Could not generate transcript', result.reason)] });
    const file = new AttachmentBuilder(Buffer.from(result.transcript, 'utf8'), {
      name: `ticket-${ticket.ticketNumber}-transcript.md`,
    });
    return interaction.editReply({
      embeds: [successEmbed('Transcript generated', `Ticket #${ticket.ticketNumber} transcript attached.`)],
      files: [file],
    });
  } catch (err) {
    log.error('Transcript failed', { error: err.stack || err.message });
    return interaction.editReply({ embeds: [errorEmbed('Error', 'Could not generate the transcript.')] });
  }
}
