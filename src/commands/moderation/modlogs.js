import { SlashCommandBuilder, PermissionFlagsBits } from 'discord.js';
import { getSettings, prisma } from '../../core/db.js';
import { brandEmbed, BRAND } from '../../core/embeds.js';
import { truncate, relativeTimestamp, formatDuration } from '../../core/utils.js';
import { requireMod } from '../../modules/moderation/commandHelpers.js';

const TYPE_EMOJI = {
  ban: '🔨', unban: '🔓', kick: '👢', timeout: '⏳', untimeout: '🔔', warn: '⚠️',
  clearwarnings: '🧹', purge: '🗑️', slowmode: '🐌', lock: '🔒', unlock: '🔓',
  lockdown: '🚨', automod: '🤖',
};

export default {
  data: new SlashCommandBuilder()
    .setName('modlogs')
    .setDescription('View moderation cases for this server or a specific member')
    .addUserOption((o) => o.setName('user').setDescription('Filter by member'))
    .addIntegerOption((o) => o.setName('case').setDescription('View a specific case number').setMinValue(1))
    .addIntegerOption((o) => o.setName('limit').setDescription('How many cases to show (1–25)').setMinValue(1).setMaxValue(25))
    .setDMPermission(false),
  category: 'moderation',

  async execute(interaction) {
    const { guild } = interaction;
    const settings = await getSettings(guild.id);
    if (!(await requireMod(interaction, settings, PermissionFlagsBits.ModerateMembers))) return;

    const user = interaction.options.getUser('user');
    const caseNumber = interaction.options.getInteger('case');
    const limit = interaction.options.getInteger('limit') ?? 10;

    if (caseNumber) {
      const modCase = await prisma.moderationCase.findUnique({
        where: { guildId_caseNumber: { guildId: guild.id, caseNumber } },
      });
      if (!modCase) {
        return interaction.reply({ embeds: [brandEmbed({ title: 'Case not found', description: `No case **#${caseNumber}** exists in this server.`, color: BRAND.warning })], ephemeral: true });
      }
      const fields = [
        { name: 'Type', value: modCase.type, inline: true },
        { name: 'Target', value: modCase.targetTag ? `${modCase.targetTag} (\`${modCase.targetId}\`)` : `\`${modCase.targetId}\``, inline: true },
        { name: 'Moderator', value: modCase.moderatorTag ? `${modCase.moderatorTag} (<@${modCase.moderatorId}>)` : `<@${modCase.moderatorId}>`, inline: true },
        { name: 'Reason', value: truncate(modCase.reason || 'No reason provided', 1024), inline: false },
        { name: 'Created', value: `<t:${Math.floor(modCase.createdAt.getTime() / 1000)}:f>`, inline: true },
        { name: 'Status', value: modCase.active ? 'Active' : 'Inactive', inline: true },
      ];
      if (modCase.durationSeconds) fields.push({ name: 'Duration', value: formatDuration(modCase.durationSeconds), inline: true });
      if (modCase.expiresAt) fields.push({ name: 'Expires', value: `<t:${Math.floor(modCase.expiresAt.getTime() / 1000)}:R>`, inline: true });
      return interaction.reply({
        embeds: [brandEmbed({ title: `Moderation Case #${modCase.caseNumber}`, color: BRAND.color, fields })],
        ephemeral: true,
      });
    }

    const where = { guildId: guild.id, ...(user ? { targetId: user.id } : {}) };
    const [cases, total] = await Promise.all([
      prisma.moderationCase.findMany({ where, orderBy: { createdAt: 'desc' }, take: limit }),
      prisma.moderationCase.count({ where }),
    ]);

    if (!cases.length) {
      return interaction.reply({ embeds: [brandEmbed({ title: 'Moderation Logs', description: 'No moderation cases found.', color: BRAND.neutral })], ephemeral: true });
    }

    const lines = cases.map((c) => {
      const emoji = TYPE_EMOJI[c.type] ?? '📌';
      const target = c.targetTag ?? c.targetId;
      return `${emoji} **#${c.caseNumber}** • \`${c.type}\` • **${truncate(target, 40)}**\n> ${truncate(c.reason || 'No reason', 120)} — <@${c.moderatorId}> • ${relativeTimestamp(c.createdAt)}`;
    });

    await interaction.reply({
      embeds: [
        brandEmbed({
          title: user ? `Moderation Logs • ${user.tag}` : 'Moderation Logs',
          description: truncate(lines.join('\n\n'), 4000),
          color: BRAND.color,
          footer: `Showing ${cases.length} of ${total} cases`,
        }),
      ],
      ephemeral: true,
    });
  },
};
