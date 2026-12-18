import { SlashCommandBuilder, PermissionFlagsBits } from 'discord.js';
import { canModerateMember } from '../../core/permissions.js';
import { getSettings, createCase, upsertUser } from '../../core/db.js';
import { logModeration } from '../../core/logging.js';
import { brandEmbed, BRAND } from '../../core/embeds.js';
import { dmUser } from '../../modules/moderation/service.js';
import { requireMod, requireBotPermission, deny } from '../../modules/moderation/commandHelpers.js';

export default {
  data: new SlashCommandBuilder()
    .setName('kick')
    .setDescription('Kick a member from the server')
    .addUserOption((o) => o.setName('user').setDescription('The member to kick').setRequired(true))
    .addStringOption((o) => o.setName('reason').setDescription('Reason for the kick').setMaxLength(500))
    .setDMPermission(false),
  category: 'moderation',

  async execute(interaction) {
    const { guild, member } = interaction;
    const settings = await getSettings(guild.id);
    if (!(await requireMod(interaction, settings, PermissionFlagsBits.KickMembers))) return;
    if (!(await requireBotPermission(interaction, PermissionFlagsBits.KickMembers, 'Kick Members'))) return;

    const user = interaction.options.getUser('user');
    const reason = interaction.options.getString('reason') || 'No reason provided';

    const target = await guild.members.fetch(user.id).catch(() => null);
    if (!target) return deny(interaction, 'Member not found', 'That user is not currently in this server.');

    const check = canModerateMember({ member, target, botMember: guild.members.me, settings });
    if (!check.ok) return deny(interaction, 'Cannot kick that member', check.reason);

    await interaction.deferReply();
    await upsertUser(user);
    const dmSent = await dmUser(user, `You have been kicked from **${guild.name}**.\n**Reason:** ${reason}`);

    try {
      await target.kick(`${reason} • by ${interaction.user.tag}`);
    } catch (err) {
      return interaction.editReply({ embeds: [brandEmbed({ title: 'Kick failed', description: err.message, color: BRAND.danger })] });
    }

    const modCase = await createCase({
      guildId: guild.id,
      type: 'kick',
      targetId: user.id,
      targetTag: user.tag,
      moderatorId: interaction.user.id,
      moderatorTag: interaction.user.tag,
      reason,
    });

    await logModeration(guild, { action: 'Kick', moderator: interaction.user, target: user, reason, caseNumber: modCase.caseNumber });

    await interaction.editReply({
      embeds: [
        brandEmbed({
          title: 'Member Kicked',
          description: `**${user.tag}** has been kicked.`,
          color: BRAND.warning,
          fields: [
            { name: 'Reason', value: reason, inline: false },
            { name: 'Case', value: `#${modCase.caseNumber}`, inline: true },
            { name: 'DM notified', value: dmSent ? 'Yes' : 'No', inline: true },
          ],
        }),
      ],
    });
  },
};
