import { SlashCommandBuilder, PermissionFlagsBits } from 'discord.js';
import { canModerateMember } from '../../core/permissions.js';
import { getSettings, createCase, prisma } from '../../core/db.js';
import { logModeration } from '../../core/logging.js';
import { brandEmbed, BRAND } from '../../core/embeds.js';
import { requireMod, requireBotPermission, deny } from '../../modules/moderation/commandHelpers.js';

export default {
  data: new SlashCommandBuilder()
    .setName('untimeout')
    .setDescription('Remove a timeout from a member')
    .addUserOption((o) => o.setName('user').setDescription('The member to un-timeout').setRequired(true))
    .addStringOption((o) => o.setName('reason').setDescription('Reason').setMaxLength(500))
    .setDMPermission(false),
  category: 'moderation',

  async execute(interaction) {
    const { guild, member } = interaction;
    const settings = await getSettings(guild.id);
    if (!(await requireMod(interaction, settings, PermissionFlagsBits.ModerateMembers))) return;
    if (!(await requireBotPermission(interaction, PermissionFlagsBits.ModerateMembers, 'Moderate Members'))) return;

    const user = interaction.options.getUser('user');
    const reason = interaction.options.getString('reason') || 'No reason provided';
    const target = await guild.members.fetch(user.id).catch(() => null);
    if (!target) return deny(interaction, 'Member not found', 'That user is not currently in this server.');

    const check = canModerateMember({ member, target, botMember: guild.members.me, settings });
    if (!check.ok) return deny(interaction, 'Cannot modify that member', check.reason);

    if (!target.isCommunicationDisabled()) {
      return deny(interaction, 'Not timed out', `**${user.tag}** is not currently timed out.`);
    }

    await interaction.deferReply();
    try {
      await target.timeout(null, `${reason} • by ${interaction.user.tag}`);
    } catch (err) {
      return interaction.editReply({ embeds: [brandEmbed({ title: 'Failed to remove timeout', description: err.message, color: BRAND.danger })] });
    }

    await prisma.moderationCase.updateMany({
      where: { guildId: guild.id, targetId: user.id, type: 'timeout', active: true },
      data: { active: false },
    });
    await prisma.temporaryPunishment.updateMany({
      where: { guildId: guild.id, userId: user.id, type: 'timeout', processed: false },
      data: { processed: true, processedAt: new Date() },
    });

    const modCase = await createCase({
      guildId: guild.id,
      type: 'untimeout',
      targetId: user.id,
      targetTag: user.tag,
      moderatorId: interaction.user.id,
      moderatorTag: interaction.user.tag,
      reason,
    });

    await logModeration(guild, { action: 'Timeout Removed', moderator: interaction.user, target: user, reason, caseNumber: modCase.caseNumber });

    await interaction.editReply({
      embeds: [
        brandEmbed({
          title: 'Timeout Removed',
          description: `**${user.tag}** can now speak again.`,
          color: BRAND.success,
          fields: [
            { name: 'Reason', value: reason, inline: false },
            { name: 'Case', value: `#${modCase.caseNumber}`, inline: true },
          ],
        }),
      ],
    });
  },
};
