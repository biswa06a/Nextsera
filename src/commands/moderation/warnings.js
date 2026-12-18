import { SlashCommandBuilder, PermissionFlagsBits } from 'discord.js';
import { getSettings, prisma } from '../../core/db.js';
import { brandEmbed, BRAND } from '../../core/embeds.js';
import { formatDuration, truncate, relativeTimestamp } from '../../core/utils.js';
import { requireMod } from '../../modules/moderation/commandHelpers.js';

export default {
  data: new SlashCommandBuilder()
    .setName('warnings')
    .setDescription('View a member’s active warning history')
    .addUserOption((o) => o.setName('user').setDescription('The member to inspect').setRequired(true))
    .setDMPermission(false),
  category: 'moderation',

  async execute(interaction) {
    const { guild } = interaction;
    const settings = await getSettings(guild.id);
    if (!(await requireMod(interaction, settings, PermissionFlagsBits.ModerateMembers))) return;

    const user = interaction.options.getUser('user');
    const warnings = await prisma.warning.findMany({
      where: { guildId: guild.id, userId: user.id, active: true },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });

    if (!warnings.length) {
      return interaction.reply({
        embeds: [brandEmbed({ title: 'Warning History', description: `**${user.tag}** has no active warnings.`, color: BRAND.success })],
        ephemeral: true,
      });
    }

    const lines = warnings.map((w, i) => {
      const caseRef = w.caseId ? ' • case' : '';
      return `**${i + 1}.** ${truncate(w.reason, 200)}\n> by <@${w.moderatorId}> • ${relativeTimestamp(w.createdAt)}${caseRef}`;
    });

    await interaction.reply({
      embeds: [
        brandEmbed({
          title: `Warning History • ${user.tag}`,
          description: truncate(lines.join('\n\n'), 4000),
          color: BRAND.warning,
          fields: [{ name: 'Total active warnings', value: String(warnings.length), inline: true }],
        }),
      ],
      ephemeral: true,
    });
  },
};
