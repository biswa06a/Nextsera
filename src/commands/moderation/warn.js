import { SlashCommandBuilder, PermissionFlagsBits } from 'discord.js';
import { getSettings, upsertUser } from '../../core/db.js';
import { brandEmbed, BRAND } from '../../core/embeds.js';
import { formatDuration } from '../../core/utils.js';
import { applyWarning, dmUser } from '../../modules/moderation/service.js';
import { requireMod, deny } from '../../modules/moderation/commandHelpers.js';

export default {
  data: new SlashCommandBuilder()
    .setName('warn')
    .setDescription('Warn a member (recorded in their warning history)')
    .addUserOption((o) => o.setName('user').setDescription('The member to warn').setRequired(true))
    .addStringOption((o) => o.setName('reason').setDescription('Reason for the warning').setRequired(true).setMaxLength(500))
    .setDMPermission(false),
  category: 'moderation',

  async execute(interaction) {
    const { guild, member } = interaction;
    const settings = await getSettings(guild.id);
    if (!(await requireMod(interaction, settings, PermissionFlagsBits.ModerateMembers))) return;

    const user = interaction.options.getUser('user');
    const reason = interaction.options.getString('reason');
    if (user.id === interaction.user.id) return deny(interaction, 'Invalid target', 'You cannot warn yourself.');
    if (user.bot) return deny(interaction, 'Invalid target', 'Bots cannot be warned.');

    await interaction.deferReply();
    await upsertUser(user);

    const targetMember = await guild.members.fetch(user.id).catch(() => null);
    const result = await applyWarning({ guild, targetUser: user, targetMember, moderator: interaction.user, reason, settings });

    const dmSent = await dmUser(
      user,
      `You have received a warning in **${guild.name}**.\n**Reason:** ${reason}\nYou now have **${result.activeCount}** active warning(s).`,
    );

    const fields = [
      { name: 'Reason', value: reason, inline: false },
      { name: 'Active warnings', value: String(result.activeCount), inline: true },
      { name: 'Case', value: `#${result.modCase.caseNumber}`, inline: true },
      { name: 'DM notified', value: dmSent ? 'Yes' : 'No', inline: true },
    ];

    if (result.escalation) {
      const esc = result.escalation;
      let text = `Threshold reached — action: **${esc.action}**`;
      if (esc.durationSeconds) text += ` (${formatDuration(esc.durationSeconds)})`;
      if (esc.error) text += ` — failed: ${esc.error}`;
      fields.push({ name: 'Escalation', value: text, inline: false });
    }

    await interaction.editReply({
      embeds: [
        brandEmbed({
          title: 'Member Warned',
          description: `**${user.tag}** has been warned.`,
          color: BRAND.warning,
          fields,
        }),
      ],
    });
  },
};
