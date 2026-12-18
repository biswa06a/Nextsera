import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } from 'discord.js';
import { prisma, getSettings } from '../../core/db.js';
import { logEvent } from '../../core/logging.js';
import { BRAND } from '../../core/embeds.js';
import { securePick, truncate } from '../../core/utils.js';
import { createLogger } from '../../logger.js';

const log = createLogger('giveaways');

/** Build the embed + buttons for a giveaway. */
export function buildGiveawayPayload(giveaway) {
  const embed = new EmbedBuilder()
    .setColor(giveaway.status === 'active' ? BRAND.color : BRAND.neutral)
    .setTitle(`🎉 ${giveaway.prize}`)
    .setFooter({ text: "NEXT'S ERA • Giveaway" });

  const lines = [];
  if (giveaway.description) lines.push(giveaway.description, '');
  lines.push(`**Winners:** ${giveaway.winnerCount}`);
  lines.push(`**Entries:** ${giveaway.entryCount}`);
  if (giveaway.requiredRoleIds?.length) lines.push(`**Required roles:** ${giveaway.requiredRoleIds.map((id) => `<@&${id}>`).join(', ')}`);
  if (giveaway.excludedRoleIds?.length) lines.push(`**Excluded roles:** ${giveaway.excludedRoleIds.map((id) => `<@&${id}>`).join(', ')}`);
  if (giveaway.minAccountAgeDays > 0) lines.push(`**Minimum account age:** ${giveaway.minAccountAgeDays} days`);
  if (giveaway.hostedBy) lines.push(`**Hosted by:** <@${giveaway.hostedBy}>`);

  if (giveaway.status === 'active') {
    lines.push('', `**Ends:** <t:${Math.floor(giveaway.endsAt.getTime() / 1000)}:R> (<t:${Math.floor(giveaway.endsAt.getTime() / 1000)}:f>)`);
  } else if (giveaway.status === 'ended') {
    const winners = giveaway.winners?.length ? giveaway.winners.map((id) => `<@${id}>`).join(', ') : 'No valid entries';
    lines.push('', `**Ended** • **Winners:** ${winners}`);
  } else if (giveaway.status === 'cancelled') {
    lines.push('', '**Cancelled**');
  }

  embed.setDescription(truncate(lines.join('\n'), 4096));

  const components = [];
  if (giveaway.status === 'active') {
    components.push(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`giveaway:enter:${giveaway.id}`).setLabel('Enter').setEmoji('🎉').setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId(`giveaway:leave:${giveaway.id}`).setLabel('Leave').setStyle(ButtonStyle.Secondary),
      ),
    );
  }
  return { embeds: [embed], components };
}

async function resolveChannel(client, guildId, channelId) {
  const guild = client.guilds.cache.get(guildId) ?? (await client.guilds.fetch(guildId).catch(() => null));
  if (!guild) return { guild: null, channel: null };
  const channel = guild.channels.cache.get(channelId) ?? (await guild.channels.fetch(channelId).catch(() => null));
  return { guild, channel };
}

async function editGiveawayMessage(client, giveaway) {
  try {
    const { channel } = await resolveChannel(client, giveaway.guildId, giveaway.channelId);
    if (!channel?.isTextBased?.() || !giveaway.messageId) return false;
    const message = await channel.messages.fetch(giveaway.messageId).catch(() => null);
    if (!message) return false;
    await message.edit(buildGiveawayPayload(giveaway));
    return true;
  } catch (err) {
    log.debug('Could not edit giveaway message', { giveawayId: giveaway.id, error: err.message });
    return false;
  }
}

/** Create a giveaway, post its message and persist it. */
export async function createGiveaway({
  guild,
  channel,
  prize,
  description = null,
  winnerCount = 1,
  durationSeconds,
  requiredRoleIds = [],
  excludedRoleIds = [],
  minAccountAgeDays = 0,
  hostedBy = null,
}) {
  const endsAt = new Date(Date.now() + durationSeconds * 1000);
  const giveaway = await prisma.giveaway.create({
    data: {
      guildId: guild.id,
      channelId: channel.id,
      prize,
      description,
      winnerCount,
      requiredRoleIds,
      excludedRoleIds,
      minAccountAgeDays,
      hostedBy,
      endsAt,
      status: 'active',
    },
  });

  const message = await channel.send(buildGiveawayPayload(giveaway));
  const updated = await prisma.giveaway.update({ where: { id: giveaway.id }, data: { messageId: message.id } });

  await logEvent(guild, 'giveaway', {
    title: 'Giveaway Started',
    description: `**${prize}** — ${winnerCount} winner(s), ends <t:${Math.floor(endsAt.getTime() / 1000)}:R>.`,
    color: BRAND.color,
    actorId: hostedBy,
    channelId: channel.id,
    messageId: message.id,
    data: { giveawayId: updated.id },
  });

  return updated;
}

/** Check whether a member may enter a giveaway. Returns { ok, reason }. */
export async function checkEligibility(member, giveaway) {
  if (giveaway.status !== 'active') return { ok: false, reason: 'This giveaway has already ended.' };
  if (new Date(giveaway.endsAt).getTime() <= Date.now()) return { ok: false, reason: 'This giveaway has ended.' };
  if (member.user.bot) return { ok: false, reason: 'Bots cannot enter giveaways.' };

  if (giveaway.requiredRoleIds?.length) {
    const hasAny = giveaway.requiredRoleIds.some((id) => member.roles.cache.has(id));
    if (!hasAny) return { ok: false, reason: 'You do not have a required role for this giveaway.' };
  }
  if (giveaway.excludedRoleIds?.length) {
    const hasExcluded = giveaway.excludedRoleIds.some((id) => member.roles.cache.has(id));
    if (hasExcluded) return { ok: false, reason: 'You hold a role that is excluded from this giveaway.' };
  }
  if (giveaway.minAccountAgeDays > 0) {
    const ageDays = (Date.now() - member.user.createdTimestamp) / 86_400_000;
    if (ageDays < giveaway.minAccountAgeDays) {
      return { ok: false, reason: `Your account must be at least ${giveaway.minAccountAgeDays} days old to enter.` };
    }
  }
  return { ok: true };
}

/** Enter a giveaway. Returns { ok, reason, alreadyEntered }. */
export async function enterGiveaway(member, giveaway) {
  const eligibility = await checkEligibility(member, giveaway);
  if (!eligibility.ok) return { ok: false, reason: eligibility.reason };

  try {
    await prisma.user.upsert({
      where: { id: member.id },
      update: { username: member.user.username, globalName: member.user.globalName ?? null, avatar: member.user.avatar ?? null },
      create: { id: member.id, username: member.user.username, globalName: member.user.globalName ?? null, avatar: member.user.avatar ?? null },
    });
    await prisma.giveawayEntry.create({
      data: { giveawayId: giveaway.id, userId: member.id, username: member.user.username },
    });
  } catch (err) {
    if (err?.code === 'P2002') return { ok: false, alreadyEntered: true, reason: 'You have already entered this giveaway.' };
    throw err;
  }

  const entryCount = await prisma.giveawayEntry.count({ where: { giveawayId: giveaway.id } });
  const updated = await prisma.giveaway.update({ where: { id: giveaway.id }, data: { entryCount } });
  await editGiveawayMessage(member.client, updated);
  return { ok: true, entryCount };
}

/** Leave a giveaway. Returns { ok, reason, entryCount }. */
export async function leaveGiveaway(member, giveaway) {
  const deleted = await prisma.giveawayEntry.deleteMany({ where: { giveawayId: giveaway.id, userId: member.id } });
  if (!deleted.count) return { ok: false, reason: 'You are not entered in this giveaway.' };
  const entryCount = await prisma.giveawayEntry.count({ where: { giveawayId: giveaway.id } });
  const updated = await prisma.giveaway.update({ where: { id: giveaway.id }, data: { entryCount } });
  await editGiveawayMessage(member.client, updated);
  return { ok: true, entryCount };
}

/** Pick eligible winners from stored entries using secure randomness. */
export async function pickWinners(client, giveaway, { exclude = [], count = null } = {}) {
  const entries = await prisma.giveawayEntry.findMany({ where: { giveawayId: giveaway.id } });
  const { guild } = await resolveChannel(client, giveaway.guildId, giveaway.channelId);
  if (!guild) return [];

  const excluded = new Set(exclude);
  const eligible = [];
  for (const entry of entries) {
    if (excluded.has(entry.userId)) continue;
    const member = guild.members.cache.get(entry.userId) ?? (await guild.members.fetch(entry.userId).catch(() => null));
    if (!member) continue; // left the server
    if (giveaway.requiredRoleIds?.length && !giveaway.requiredRoleIds.some((id) => member.roles.cache.has(id))) continue;
    if (giveaway.excludedRoleIds?.length && giveaway.excludedRoleIds.some((id) => member.roles.cache.has(id))) continue;
    eligible.push(entry.userId);
  }

  const winnerCount = Math.min(count ?? giveaway.winnerCount, eligible.length);
  return securePick(eligible, winnerCount);
}

async function announceWinners(client, giveaway, winners, { reroll = false } = {}) {
  const { guild, channel } = await resolveChannel(client, giveaway.guildId, giveaway.channelId);
  if (!guild) return;

  const mentions = winners.map((id) => `<@${id}>`).join(', ');
  const text = winners.length
    ? `${reroll ? '🔄 **Giveaway rerolled!**' : '🎉 **Giveaway ended!**'} Winners for **${giveaway.prize}**: ${mentions}`
    : `😔 **Giveaway ended** — **${giveaway.prize}** had no valid entries.`;

  if (channel?.isTextBased?.()) {
    await channel.send({ content: text, allowedMentions: { users: winners } }).catch(() => {});
  }

  for (const userId of winners) {
    const user = await client.users.fetch(userId).catch(() => null);
    if (!user) continue;
    await user
      .send(`🎉 Congratulations! You won **${giveaway.prize}** in **${guild.name}**!${reroll ? ' (Reroll)' : ''}`)
      .catch(() => {});
  }
}

/** End an active giveaway: select winners, update DB + message, announce. */
export async function endGiveaway(client, giveaway, { reroll = false } = {}) {
  if (giveaway.status !== 'active' && !reroll) return { ok: false, reason: 'Giveaway is not active.' };

  const winners = await pickWinners(client, giveaway);
  const updated = await prisma.giveaway.update({
    where: { id: giveaway.id },
    data: { status: 'ended', endedAt: new Date(), winners },
  });

  await editGiveawayMessage(client, updated);
  await announceWinners(client, updated, winners);

  const { guild } = await resolveChannel(client, giveaway.guildId, giveaway.channelId);
  if (guild) {
    await logEvent(guild, 'giveaway', {
      title: 'Giveaway Ended',
      description: `**${giveaway.prize}** ended with **${winners.length}** winner(s): ${winners.map((id) => `<@${id}>`).join(', ') || 'none'}`,
      color: BRAND.success,
      channelId: giveaway.channelId,
      messageId: giveaway.messageId,
      data: { giveawayId: giveaway.id, winners, entries: giveaway.entryCount },
    });
  }
  return { ok: true, winners };
}

/** Reroll a finished giveaway, excluding previous winners when possible. */
export async function rerollGiveaway(client, giveaway, { count = null } = {}) {
  if (giveaway.status !== 'ended') return { ok: false, reason: 'Only ended giveaways can be rerolled.' };
  const previous = giveaway.winners ?? [];
  let winners = await pickWinners(client, giveaway, { exclude: previous, count });
  if (!winners.length) {
    // Not enough other entrants — allow previous winners to win again
    winners = await pickWinners(client, giveaway, { count });
  }
  if (!winners.length) return { ok: false, reason: 'There are no eligible entries to reroll.' };

  const updated = await prisma.giveaway.update({ where: { id: giveaway.id }, data: { winners } });
  await editGiveawayMessage(client, updated);
  await announceWinners(client, updated, winners, { reroll: true });

  const { guild } = await resolveChannel(client, giveaway.guildId, giveaway.channelId);
  if (guild) {
    await logEvent(guild, 'giveaway', {
      title: 'Giveaway Rerolled',
      description: `**${giveaway.prize}** rerolled. New winners: ${winners.map((id) => `<@${id}>`).join(', ')}`,
      color: BRAND.accent,
      channelId: giveaway.channelId,
      messageId: giveaway.messageId,
      data: { giveawayId: giveaway.id, winners, previous },
    });
  }
  return { ok: true, winners };
}

/** Scheduler entry point: end all giveaways whose timer has elapsed. */
export async function processExpiredGiveaways(client) {
  const due = await prisma.giveaway.findMany({
    where: { status: 'active', endsAt: { lte: new Date() } },
    take: 25,
  });
  for (const giveaway of due) {
    try {
      await endGiveaway(client, giveaway);
      log.info('Ended giveaway', { giveawayId: giveaway.id, prize: giveaway.prize });
    } catch (err) {
      log.error('Failed to end giveaway', { giveawayId: giveaway.id, error: err.stack || err.message });
    }
  }
  return due.length;
}

export { editGiveawayMessage, resolveChannel };
