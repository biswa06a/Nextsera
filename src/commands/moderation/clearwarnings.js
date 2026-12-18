import { SlashCommandBuilder, PermissionFlagsBits } from 'discord.js';
import { getSettings, createCase } from '../../core/db.js';
import { logModeration } from '../../core/logging.js';
import { brandEmbed, BRAND } from '../../core/embeds.js';
import { clearWarnings } from '../../modules/moderation/service.js';
import { requireMod } from '../../modules/moderation/commandHelpers.js';

export default {
  data: new SlashCommandBuilder()
    .setName('clearwarnings')
    .setDescription('Clear all active warnings for a member')
    .addUserOption((o) => o.setName('user').setDescription('The member whose warnings to clear').setRequired(true))
    .addStringOption((o) => o.setName('reason').setDescription('Reason').setMaxLength(500))
    .setDMPermission(false),
  category: 'moderation',

  async execute(interaction) {
    const { guild } = interaction;
    const settings = await getSettings(guild.id);
    if (!(await requireMod(interaction, settings, PermissionFlagsBits.ModerateMembers))) return;

    const user = interaction.options.getUser('user');
    const reason = interaction.options.getString('reason') || 'Warnings cleared';

    await interaction.deferReply();
    const cleared = await clearWarnings({ guild, userId: user.id, moderator: interaction.user });

    if (!cleared) {
      return interaction.editReply({
        embeds: [brandEmbed({ title: 'Nothing to clear', description: `**${user.tag}** has no active warnings.`, color: BRAND.neutral })],
      });
    }

    const modCase = await createCase({
      guildId: guild.id,
      type: 'clearwarnings',
      targetId: user.id,
      targetTag: user.tag,
      moderatorId: interaction.user.id,
      moderatorTag: interaction.user.tag,
      reason,
      metadata: { cleared },
    });

    await logModeration(guild, { action: 'Clear Warnings', moderator: interaction.user, target: user, reason, caseNumber: modCase.caseNumber, extraFields: [{ name: 'Cleared', value: String(cleared), inline: true }] });

    await interaction.editReply({
      embeds: [
        brandEmbed({
          title: 'Warnings Cleared',
          description: `Cleared **${cleared}** warning(s) for **${user.tag}**.`,
          color: BRAND.success,
          fields: [{ name: 'Case', value: `#${modCase.caseNumber}`, inline: true }],
        }),
      ],
    });
  },
};
