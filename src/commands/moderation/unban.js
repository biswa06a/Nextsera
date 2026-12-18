import { SlashCommandBuilder, PermissionFlagsBits } from 'discord.js';
import { getSettings, createCase, prisma } from '../../core/db.js';
import { logModeration } from '../../core/logging.js';
import { brandEmbed, BRAND } from '../../core/embeds.js';
import { isSnowflake } from '../../core/utils.js';
import { requireMod, requireBotPermission, deny } from '../../modules/moderation/commandHelpers.js';

export default {
  data: new SlashCommandBuilder()
    .setName('unban')
    .setDescription('Unban a user by their ID')
    .addStringOption((o) => o.setName('user_id').setDescription('The Discord user ID to unban').setRequired(true))
    .addStringOption((o) => o.setName('reason').setDescription('Reason for the unban').setMaxLength(500))
    .setDMPermission(false),
  category: 'moderation',

  async execute(interaction, ctx) {
    const { guild } = interaction;
    const settings = await getSettings(guild.id);
    if (!(await requireMod(interaction, settings, PermissionFlagsBits.BanMembers))) return;
    if (!(await requireBotPermission(interaction, PermissionFlagsBits.BanMembers, 'Ban Members'))) return;

    const userId = interaction.options.getString('user_id').trim();
    const reason = interaction.options.getString('reason') || 'No reason provided';
    if (!isSnowflake(userId)) return deny(interaction, 'Invalid user ID', 'Provide a valid Discord user ID (numeric).');

    await interaction.deferReply();

    const ban = await guild.bans.fetch(userId).catch(() => null);
    if (!ban) return interaction.editReply({ embeds: [brandEmbed({ title: 'Not banned', description: `User \`${userId}\` is not banned in this server.`, color: BRAND.warning })] });

    try {
      await guild.bans.remove(userId, `${reason} • by ${interaction.user.tag}`);
    } catch (err) {
      return interaction.editReply({ embeds: [brandEmbed({ title: 'Unban failed', description: err.message, color: BRAND.danger })] });
    }

    // Close any open ban cases and pending temporary-ban timers
    await prisma.moderationCase.updateMany({ where: { guildId: guild.id, targetId: userId, type: 'ban', active: true }, data: { active: false } });
    await prisma.temporaryPunishment.updateMany({ where: { guildId: guild.id, userId, type: 'ban', processed: false }, data: { processed: true, processedAt: new Date() } });

    const modCase = await createCase({
      guildId: guild.id,
      type: 'unban',
      targetId: userId,
      targetTag: ban.user?.tag ?? null,
      moderatorId: interaction.user.id,
      moderatorTag: interaction.user.tag,
      reason,
    });

    await logModeration(guild, { action: 'Unban', moderator: interaction.user, target: ban.user ?? { id: userId }, reason, caseNumber: modCase.caseNumber });

    await interaction.editReply({
      embeds: [
        brandEmbed({
          title: 'Member Unbanned',
          description: `**${ban.user?.tag ?? userId}** has been unbanned.`,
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
