import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  PermissionFlagsBits,
  StringSelectMenuBuilder,
  AttachmentBuilder,
} from 'discord.js';
import { prisma, getSettings, nextTicketNumber } from '../../core/db.js';
import { brandEmbed, BRAND } from '../../core/embeds.js';
import { logEvent } from '../../core/logging.js';
import { truncate } from '../../core/utils.js';
import { createLogger } from '../../logger.js';

const log = createLogger('tickets');

const DEFAULT_PANEL_TITLE = 'Support Tickets';
const DEFAULT_PANEL_DESCRIPTION = 'Need help? Open a ticket below and our staff will assist you.';

/** Fetch (or create) the ticket configuration for a guild. */
export async function getTicketConfig(guildId) {
  return prisma.ticketConfiguration.upsert({
    where: { guildId },
    update: {},
    create: { guildId },
  });
}

export async function updateTicketConfig(guildId, data) {
  return prisma.ticketConfiguration.upsert({
    where: { guildId },
    update: data,
    create: { guildId, ...data },
  });
}

/** Build the ticket panel message payload (embed + button or category dropdown). */
export function buildPanelPayload(config) {
  const embed = brandEmbed({
    title: config.panelTitle || DEFAULT_PANEL_TITLE,
    description: config.panelDescription || DEFAULT_PANEL_DESCRIPTION,
    color: BRAND.color,
    footer: "NEXT'S ERA • Support",
  });

  const categories = Array.isArray(config.categories) ? config.categories : [];
  const components = [];

  if (categories.length) {
    const menu = new StringSelectMenuBuilder()
      .setCustomId('ticket:open:select')
      .setPlaceholder('Choose a ticket category…')
      .addOptions(
        categories.slice(0, 25).map((cat) => ({
          label: truncate(cat.label || 'Support', 100),
          value: String(cat.id),
          description: cat.description ? truncate(cat.description, 100) : undefined,
          emoji: cat.emoji || undefined,
        })),
      );
    components.push(new ActionRowBuilder().addComponents(menu));
  } else {
    components.push(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId('ticket:open:default')
          .setLabel('Open a Ticket')
          .setEmoji('🎫')
          .setStyle(ButtonStyle.Primary),
      ),
    );
  }

  return { embeds: [embed], components };
}

/** Is this member allowed to act as ticket staff? */
export function isTicketStaff(member, config) {
  if (!member) return false;
  if (member.permissions?.has(PermissionFlagsBits.ManageChannels)) return true;
  if (member.permissions?.has(PermissionFlagsBits.ManageMessages)) return true;
  const staffRoles = config?.staffRoleIds ?? [];
  return staffRoles.some((id) => member.roles?.cache?.has(id));
}

/** Find the active (open or claimed) ticket for a user in a guild. */
export async function findActiveTicket(guildId, userId) {
  return prisma.ticket.findFirst({
    where: { guildId, userId, status: { in: ['open', 'claimed'] } },
    orderBy: { createdAt: 'desc' },
  });
}

export async function getTicketByChannel(channelId) {
  return prisma.ticket.findUnique({ where: { channelId } });
}

export async function getTicketById(id) {
  return prisma.ticket.findUnique({ where: { id } });
}

/**
 * Create a ticket channel for a member.
 * Returns { ok, ticket, channel, existing? }.
 */
export async function createTicket({ guild, member, categoryKey = null, config = null }) {
  const cfg = config ?? (await getTicketConfig(guild.id));
  const settings = await getSettings(guild.id);

  const existing = await findActiveTicket(guild.id, member.id);
  if (existing) {
    const existingChannel = guild.channels.cache.get(existing.channelId) ?? (await guild.channels.fetch(existing.channelId).catch(() => null));
    if (existingChannel) {
      return { ok: false, existing: true, ticket: existing, channel: existingChannel, reason: `You already have an open ticket: <#${existing.channelId}>` };
    }
    // Channel was deleted out-of-band — close the stale record so a new ticket can be opened.
    await prisma.ticket.update({ where: { id: existing.id }, data: { status: 'closed', closedAt: new Date() } }).catch(() => {});
  }

  const categories = Array.isArray(cfg.categories) ? cfg.categories : [];
  const category = categoryKey ? categories.find((c) => String(c.id) === String(categoryKey)) : null;
  const parentId = category?.categoryId || cfg.categoryId || null;
  const parent = parentId ? guild.channels.cache.get(parentId) ?? (await guild.channels.fetch(parentId).catch(() => null)) : null;

  const me = guild.members.me;
  if (!me?.permissions.has(PermissionFlagsBits.ManageChannels)) {
    return { ok: false, reason: 'I need the **Manage Channels** permission to create ticket channels.' };
  }

  const ticketNumber = await nextTicketNumber(guild.id);
  const safeName = member.user.username.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 20) || 'user';
  const channelName = `ticket-${ticketNumber}-${safeName}`.slice(0, 100);

  const overwrites = [
    { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
    {
      id: member.id,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.AttachFiles,
        PermissionFlagsBits.EmbedLinks,
      ],
    },
    {
      id: me.id,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.ManageChannels,
        PermissionFlagsBits.ManageMessages,
        PermissionFlagsBits.EmbedLinks,
        PermissionFlagsBits.AttachFiles,
      ],
    },
  ];
  for (const roleId of cfg.staffRoleIds ?? []) {
    if (roleId === guild.roles.everyone.id) continue;
    overwrites.push({
      id: roleId,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.AttachFiles,
        PermissionFlagsBits.EmbedLinks,
      ],
    });
  }

  let channel;
  try {
    channel = await guild.channels.create({
      name: channelName,
      type: ChannelType.GuildText,
      parent: parent?.type === ChannelType.GuildCategory ? parent.id : undefined,
      topic: truncate(`Ticket #${ticketNumber} • ${member.user.tag}${category?.label ? ` • ${category.label}` : ''}`, 1024),
      permissionOverwrites: overwrites,
    });
  } catch (err) {
    return { ok: false, reason: `Could not create the ticket channel: ${err.message}` };
  }

  let ticket;
  try {
    ticket = await prisma.ticket.create({
      data: {
        guildId: guild.id,
        channelId: channel.id,
        userId: member.id,
        username: member.user.username,
        ticketNumber,
        categoryKey: category?.id ?? null,
        categoryLabel: category?.label ?? null,
        status: 'open',
      },
    });
  } catch (err) {
    // Roll back the channel if the DB insert fails.
    await channel.delete('Ticket creation failed').catch(() => {});
    if (err?.code === 'P2002') {
      return { ok: false, reason: 'A ticket with that number already exists. Please try again.' };
    }
    throw err;
  }

  const openText = (cfg.openMessage || 'Hey {user}, thanks for opening a ticket. Please describe your issue and a staff member will be with you shortly.')
    .replace(/\{user\}/g, `<@${member.id}>`)
    .replace(/\{username\}/g, member.user.username)
    .replace(/\{server\}/g, guild.name)
    .replace(/\{ticketNumber\}/g, String(ticketNumber));

  const embed = brandEmbed({
    title: `Ticket #${ticketNumber}${category?.label ? ` • ${category.label}` : ''}`,
    description: openText,
    color: BRAND.color,
    footer: "NEXT'S ERA • Tickets",
    fields: [
      { name: 'Opened by', value: `<@${member.id}>`, inline: true },
      { name: 'Status', value: '🟢 Open', inline: true },
    ],
  });

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`ticket:claim:${ticket.id}`).setLabel('Claim').setEmoji('🙋').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(`ticket:close:${ticket.id}`).setLabel('Close').setEmoji('🔒').setStyle(ButtonStyle.Danger),
  );

  await channel
    .send({
      content: `<@${member.id}>${cfg.staffRoleIds?.length ? ` ${cfg.staffRoleIds.map((id) => `<@&${id}>`).join(' ')}` : ''}`,
      embeds: [embed],
      components: [row],
      allowedMentions: { users: [member.id], roles: cfg.staffRoleIds ?? [] },
    })
    .catch(() => {});

  await logEvent(guild, 'ticket', {
    title: 'Ticket Opened',
    description: `Ticket **#${ticketNumber}** opened by <@${member.id}> in <#${channel.id}>${category?.label ? ` (${category.label})` : ''}.`,
    color: BRAND.accent,
    actorId: member.id,
    channelId: channel.id,
    data: { ticketId: ticket.id, ticketNumber },
  });

  return { ok: true, ticket, channel };
}

/** Claim a ticket for a staff member. */
export async function claimTicket(ticket, staffMember) {
  if (ticket.status === 'closed') return { ok: false, reason: 'This ticket is closed.' };
  if (ticket.claimedBy && ticket.claimedBy !== staffMember.id) {
    return { ok: false, reason: `This ticket is already claimed by <@${ticket.claimedBy}>.` };
  }
  const updated = await prisma.ticket.update({
    where: { id: ticket.id },
    data: { status: 'claimed', claimedBy: staffMember.id },
  });
  return { ok: true, ticket: updated };
}

/** Reopen a closed ticket. */
export async function reopenTicket(ticket, { reopenedBy = null, guild = null } = {}) {
  if (ticket.status !== 'closed') return { ok: false, reason: 'This ticket is not closed.' };

  const updated = await prisma.ticket.update({
    where: { id: ticket.id },
    data: { status: 'open', closedBy: null, closedAt: null },
  });

  if (guild) {
    const channel = guild.channels.cache.get(ticket.channelId) ?? (await guild.channels.fetch(ticket.channelId).catch(() => null));
    if (channel) {
      await channel.permissionOverwrites
        .edit(ticket.userId, {
          SendMessages: true,
          ViewChannel: true,
          ReadMessageHistory: true,
          AttachFiles: true,
        })
        .catch(() => {});
      await channel.setName(`ticket-${ticket.ticketNumber}`).catch(() => {});
      await channel
        .send({
          embeds: [
            brandEmbed({
              title: 'Ticket Reopened',
              description: `${reopenedBy ? `<@${reopenedBy}> reopened` : 'This ticket was reopened'}. A staff member will assist you shortly.`,
              color: BRAND.success,
            }),
          ],
        })
        .catch(() => {});
    }
    await logEvent(guild, 'ticket', {
      title: 'Ticket Reopened',
      description: `Ticket **#${ticket.ticketNumber}** was reopened${reopenedBy ? ` by <@${reopenedBy}>` : ''}.`,
      color: BRAND.success,
      actorId: reopenedBy,
      channelId: ticket.channelId,
      data: { ticketId: ticket.id, ticketNumber: ticket.ticketNumber },
    });
  }
  return { ok: true, ticket: updated };
}

/** Build a markdown transcript from a channel's recent messages. */
export async function buildTranscript(channel, ticket, guildName = '') {
  let messages;
  try {
    const fetched = await channel.messages.fetch({ limit: 100 });
    messages = [...fetched.values()].sort((a, b) => a.createdTimestamp - b.createdTimestamp);
  } catch {
    messages = [];
  }

  const lines = [];
  lines.push(`# Ticket #${ticket.ticketNumber} Transcript`);
  lines.push('');
  lines.push(`- **Server:** ${guildName || ticket.guildId}`);
  lines.push(`- **Channel:** #${channel.name} (\`${channel.id}\`)`);
  lines.push(`- **Opened by:** ${ticket.username ?? ticket.userId} (\`${ticket.userId}\`)`);
  lines.push(`- **Category:** ${ticket.categoryLabel ?? 'General'}`);
  lines.push(`- **Status:** ${ticket.status}`);
  lines.push(`- **Generated:** ${new Date().toISOString()}`);
  lines.push('');
  lines.push('---');
  lines.push('');

  for (const msg of messages) {
    const ts = new Date(msg.createdTimestamp).toISOString();
    const author = `${msg.author.tag} (${msg.author.id})`;
    lines.push(`**[${ts}] ${author}**`);
    if (msg.content) lines.push(msg.content);
    if (msg.attachments?.size) {
      for (const att of msg.attachments.values()) lines.push(`📎 [${att.name}](${att.url})`);
    }
    if (msg.embeds?.length) lines.push(`_(${msg.embeds.length} embed(s))_`);
    lines.push('');
  }

  if (!messages.length) lines.push('_No messages were recorded._');
  return lines.join('\n');
}

/** Close a ticket: generate + store transcript, lock the channel for the user, notify. */
export async function closeTicket({ ticket, guild, closedBy = null, channel = null, reason = null, config = null }) {
  if (ticket.status === 'closed') return { ok: false, reason: 'This ticket is already closed.' };

  const cfg = config ?? (await getTicketConfig(guild.id));
  const chan = channel ?? guild.channels.cache.get(ticket.channelId) ?? (await guild.channels.fetch(ticket.channelId).catch(() => null));

  let transcript = null;
  if (chan) {
    transcript = await buildTranscript(chan, ticket, guild.name);
  }

  const updated = await prisma.ticket.update({
    where: { id: ticket.id },
    data: {
      status: 'closed',
      closedBy,
      closedAt: new Date(),
      transcript,
      transcriptAt: transcript ? new Date() : null,
    },
  });

  if (chan) {
    await chan.permissionOverwrites
      .edit(ticket.userId, { SendMessages: false, AttachFiles: false })
      .catch(() => {});
    await chan.setName(`closed-${ticket.ticketNumber}`).catch(() => {});

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`ticket:reopen:${ticket.id}`).setLabel('Reopen').setEmoji('🔓').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`ticket:delete:${ticket.id}`).setLabel('Delete').setEmoji('🗑️').setStyle(ButtonStyle.Danger),
    );

    await chan
      .send({
        embeds: [
          brandEmbed({
            title: 'Ticket Closed',
            description: `This ticket was closed${closedBy ? ` by <@${closedBy}>` : ''}.${reason ? `\n**Reason:** ${reason}` : ''}`,
            color: BRAND.neutral,
          }),
        ],
        components: [row],
      })
      .catch(() => {});
  }

  // Send transcript to the configured log channel.
  if (cfg.logChannelId && transcript) {
    const logChannel = guild.channels.cache.get(cfg.logChannelId) ?? (await guild.channels.fetch(cfg.logChannelId).catch(() => null));
    if (logChannel?.isTextBased?.()) {
      const file = new AttachmentBuilder(Buffer.from(transcript, 'utf8'), {
        name: `ticket-${ticket.ticketNumber}-transcript.md`,
      });
      await logChannel
        .send({
          embeds: [
            brandEmbed({
              title: `Ticket #${ticket.ticketNumber} Closed`,
              description: `Closed by ${closedBy ? `<@${closedBy}>` : 'system'}.\nOpened by <@${ticket.userId}>.`,
              color: BRAND.neutral,
              footer: "NEXT'S ERA • Tickets",
            }),
          ],
          files: [file],
        })
        .catch(() => {});
    }
  }

  await logEvent(guild, 'ticket', {
    title: 'Ticket Closed',
    description: `Ticket **#${ticket.ticketNumber}** was closed${closedBy ? ` by <@${closedBy}>` : ''}.`,
    color: BRAND.warning,
    actorId: closedBy,
    channelId: ticket.channelId,
    data: { ticketId: ticket.id, ticketNumber: ticket.ticketNumber },
  });

  return { ok: true, ticket: updated, transcript };
}

/** Delete a ticket's channel and database record. */
export async function deleteTicket({ ticket, guild, deletedBy = null }) {
  const channel = guild.channels.cache.get(ticket.channelId) ?? (await guild.channels.fetch(ticket.channelId).catch(() => null));
  if (channel) {
    await channel.delete(`Ticket deleted${deletedBy ? ` by ${deletedBy}` : ''}`).catch(() => {});
  }
  await prisma.ticket.delete({ where: { id: ticket.id } }).catch(() => {});

  await logEvent(guild, 'ticket', {
    title: 'Ticket Deleted',
    description: `Ticket **#${ticket.ticketNumber}** (channel \`${ticket.channelId}\`) was deleted${deletedBy ? ` by <@${deletedBy}>` : ''}.`,
    color: BRAND.danger,
    actorId: deletedBy,
    data: { ticketId: ticket.id, ticketNumber: ticket.ticketNumber },
  });

  return { ok: true };
}

/** Regenerate and store a transcript on demand; returns the transcript text. */
export async function refreshTranscript({ ticket, guild, channel = null }) {
  const chan = channel ?? guild.channels.cache.get(ticket.channelId) ?? (await guild.channels.fetch(ticket.channelId).catch(() => null));
  if (!chan) return { ok: false, reason: 'Ticket channel no longer exists.' };
  const transcript = await buildTranscript(chan, ticket, guild.name);
  await prisma.ticket.update({
    where: { id: ticket.id },
    data: { transcript, transcriptAt: new Date() },
  });
  return { ok: true, transcript };
}
