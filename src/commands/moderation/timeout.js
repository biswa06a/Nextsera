import { SlashCommandBuilder, PermissionFlagsBits } from 'discord.js';
import { canModerateMember } from '../../core/permissions.js';
import { getSettings, createCase, prisma, upsertUser } from '../../core/db.js';
import { logModeration } from '../../core/logging.js';
import { brandEmbed, BRAND } from '../../core/embeds.js';
import { parseDuration, formatDuration } from '../../core/utils.js';
import { dmUser } from '../../modules/moderation/service.js';
import { requireMod, requireBotPermission, deny } from '../../modules/moderation/commandHelpers.js';

const MAX_TIMEOUT = 28 * 24 * 3600;

export default {
  data: new SlashCommandBuilder()
    .setName('timeout')
    .setDescription('Time out a member (Discord native timeout)')
    .addUserOption((o) => o.setName('user').setDescription('The member to time out').setRequired(true))
    .addStringOption((o) => o.setName('duration').setDescription('Duration, e.g. 10m, 2h, 7d (max 28d)').setRequired(true))
    .addStringOption((o) => o.setName('reason').setDescription('Reason for the timeout').setMaxLength(500))
    .setDMPermission(false),
  category: 'moderation',

  async execute(interaction) {
    const { guild, member } = interaction;
    const settings = await getSettings(guild.id);
    if (!(await requireMod(interaction, settings, PermissionFlagsBits.ModerateMembers))) return;
    if (!(await requireBotPermission(interaction, PermissionFlagsBits.ModerateMembers, 'Moderate Members'))) return;

    const user = interaction.options.getUser('user');
    const reason = interaction.options.getString('reason') || 'No reason provided';
    const seconds = parseDuration(interaction.options.getString('duration'));
    if (!seconds) return deny(interaction, 'Invalid duration', 'Use a format like `10m`, `2h`, `7d`.');
    if (seconds > MAX_TIMEOUT) return deny(interaction, 'Duration too long', 'Discord timeouts can last at most 28 days.');

    const target = await guild.members.fetch(user.id).catch(() => null);
    if (!target) return deny(interaction, 'Member not found', 'That user is not currently in this server.');

    const check = canModerateMember({ member, target, botMember: guild.members.me, settings });
    if (!check.ok) return deny(interaction, 'Cannot time out that member', check.reason);

    await interaction.deferReply();
    await upsertUser(user);

    try {
      await target.timeout(seconds * 1000, `${reason} • by ${interaction.user.tag}`);
    } catch (err) {
      return interaction.editReply({ embeds: [brandEmbed({ title: 'Timeout failed', description: err.message, color: BRAND.danger })] });
    }

    const expiresAt = new Date(Date.now() + seconds * 1000);
    const modCase = await createCase({
      guildId: guild.id,
      type: 'timeout',
      targetId: user.id,
      targetTag: user.tag,
      moderatorId: interaction.user.id,
      moderatorTag: interaction.user.tag,
      reason,
      durationSeconds: seconds,
      expiresAt,
    });

    await prisma.temporaryPunishment.create({
      data: { guildId: guild.id, userId: user.id, type: 'timeout', caseId: modCase.id, reason, expiresAt },
    });

    const dmSent = await dmUser(user, `You have been timed out in **${guild.name}** for ${formatDuration(seconds)}.\n**Reason:** ${reason}`);
    await logModeration(guild, {
      action: 'Timeout',
      moderator: interaction.user,
      target: user,
      reason,
      caseNumber: modCase.caseNumber,
      duration: formatDuration(seconds),
    });

    await interaction.editReply({
      embeds: [
        brandEmbed({
          title: 'Member Timed Out',
          description: `**${user.tag}** has been timed out until <t:${Math.floor(expiresAt.getTime() / 1000)}:f>.`,
          color: BRAND.warning,
          fields: [
            { name: 'Reason', value: reason, inline: false },
            { name: 'Duration', value: formatDuration(seconds), inline: true },
            { name: 'Case', value: `#${modCase.caseNumber}`, inline: true },
            { name: 'DM notified', value: dmSent ? 'Yes' : 'No', inline: true },
          ],
        }),
      ],
    });
  },
};
