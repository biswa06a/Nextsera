import { SlashCommandBuilder, PermissionFlagsBits } from 'discord.js';
import { canModerateMember } from '../../core/permissions.js';
import { getSettings, createCase, prisma, upsertUser } from '../../core/db.js';
import { logModeration } from '../../core/logging.js';
import { brandEmbed, BRAND } from '../../core/embeds.js';
import { parseDuration, formatDuration } from '../../core/utils.js';
import { dmUser } from '../../modules/moderation/service.js';
import { requireMod, requireBotPermission, deny } from '../../modules/moderation/commandHelpers.js';

export default {
  data: new SlashCommandBuilder()
    .setName('ban')
    .setDescription('Ban a member from the server (optionally temporary)')
    .addUserOption((o) => o.setName('user').setDescription('The member to ban').setRequired(true))
    .addStringOption((o) => o.setName('reason').setDescription('Reason for the ban').setMaxLength(500))
    .addStringOption((o) => o.setName('duration').setDescription('Temporary ban duration, e.g. 1h, 3d (leave empty for permanent)'))
    .setDMPermission(false),
  category: 'moderation',

  async execute(interaction, ctx) {
    const { guild, member } = interaction;
    const settings = await getSettings(guild.id);
    if (!(await requireMod(interaction, settings, PermissionFlagsBits.BanMembers))) return;
    if (!(await requireBotPermission(interaction, PermissionFlagsBits.BanMembers, 'Ban Members'))) return;

    const user = interaction.options.getUser('user');
    const reason = interaction.options.getString('reason') || 'No reason provided';
    const durationInput = interaction.options.getString('duration');

    let durationSeconds = null;
    if (durationInput) {
      durationSeconds = parseDuration(durationInput);
      if (!durationSeconds) return deny(interaction, 'Invalid duration', 'Use a format like `30m`, `12h`, `7d`.');
      if (durationSeconds > 365 * 86400) return deny(interaction, 'Duration too long', 'Temporary bans can last at most 365 days.');
    }

    if (user.id === ctx.client.user.id) return deny(interaction, 'Invalid target', 'I cannot ban myself.');
    if (user.id === guild.ownerId) return deny(interaction, 'Invalid target', 'The server owner cannot be banned.');

    const targetMember = await guild.members.fetch(user.id).catch(() => null);
    if (targetMember) {
      const check = canModerateMember({ member, target: targetMember, botMember: guild.members.me, settings });
      if (!check.ok) return deny(interaction, 'Cannot ban that member', check.reason);
    }

    await interaction.deferReply();

    await upsertUser(user);
    const dmSent = await dmUser(
      user,
      `You have been banned from **${guild.name}**.${durationSeconds ? ` Duration: ${formatDuration(durationSeconds)}.` : ''}\n**Reason:** ${reason}`,
    );

    try {
      await guild.bans.create(user.id, { reason: `${reason} • by ${interaction.user.tag}` });
    } catch (err) {
      return interaction.editReply({
        embeds: [brandEmbed({ title: 'Ban failed', description: `Discord rejected the ban: ${err.message}`, color: BRAND.danger })],
      });
    }

    const expiresAt = durationSeconds ? new Date(Date.now() + durationSeconds * 1000) : null;
    const modCase = await createCase({
      guildId: guild.id,
      type: 'ban',
      targetId: user.id,
      targetTag: user.tag,
      moderatorId: interaction.user.id,
      moderatorTag: interaction.user.tag,
      reason,
      durationSeconds,
      expiresAt,
    });

    if (expiresAt) {
      await prisma.temporaryPunishment.create({
        data: { guildId: guild.id, userId: user.id, type: 'ban', caseId: modCase.id, reason, expiresAt },
      });
    }

    await logModeration(guild, {
      action: durationSeconds ? 'Temporary Ban' : 'Ban',
      moderator: interaction.user,
      target: user,
      reason,
      caseNumber: modCase.caseNumber,
      duration: durationSeconds ? formatDuration(durationSeconds) : null,
    });

    await interaction.editReply({
      embeds: [
        brandEmbed({
          title: 'Member Banned',
          description: `**${user.tag}** has been ${durationSeconds ? 'temporarily ' : ''}banned.`,
          color: BRAND.danger,
          fields: [
            { name: 'Reason', value: reason, inline: false },
            { name: 'Case', value: `#${modCase.caseNumber}`, inline: true },
            ...(durationSeconds ? [{ name: 'Duration', value: formatDuration(durationSeconds), inline: true }] : []),
            { name: 'DM notified', value: dmSent ? 'Yes' : 'No', inline: true },
          ],
        }),
      ],
    });
  },
};
