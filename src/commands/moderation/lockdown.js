import { SlashCommandBuilder, PermissionFlagsBits } from 'discord.js';
import { getSettings } from '../../core/db.js';
import { brandEmbed, BRAND } from '../../core/embeds.js';
import { confirmAction } from '../../core/confirm.js';
import { lockdownGuild, liftLockdown } from '../../modules/moderation/lockdownService.js';
import { deny } from '../../modules/moderation/commandHelpers.js';

export default {
  data: new SlashCommandBuilder()
    .setName('lockdown')
    .setDescription('Emergency server lockdown — blocks @everyone from sending messages in all text channels')
    .addStringOption((o) =>
      o.setName('action').setDescription('Lock the server down or lift an existing lockdown').setRequired(true)
        .addChoices({ name: 'Lock down', value: 'lock' }, { name: 'Lift lockdown', value: 'unlock' }))
    .addStringOption((o) => o.setName('reason').setDescription('Reason').setMaxLength(500))
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .setDMPermission(false),
  category: 'moderation',

  async execute(interaction) {
    const { guild, member } = interaction;
    if (!member.permissions.has(PermissionFlagsBits.Administrator)) {
      return deny(interaction, 'Permission denied', 'Only administrators can use lockdown.');
    }
    const settings = await getSettings(guild.id);
    const action = interaction.options.getString('action');
    const reason = interaction.options.getString('reason') || 'Emergency lockdown';

    if (action === 'lock') {
      if (settings.lockdown) {
        return deny(interaction, 'Already locked down', 'The server is already in lockdown. Use `/lockdown action:unlock` to lift it.');
      }
      const confirmed = await confirmAction(interaction, {
        title: 'Start server lockdown?',
        description: 'This will deny **Send Messages** for @everyone in every text channel where they can currently send messages. You can undo it with `/lockdown action:unlock`.',
        confirmLabel: 'Lock down server',
        danger: true,
      });
      if (!confirmed) return;

      const result = await lockdownGuild(guild, { reason, actor: interaction.user });
      return interaction.followUp({
        embeds: [brandEmbed({
          title: '🚨 Lockdown Enabled',
          description: `Locked **${result.changed.length}** channel(s). Use \`/lockdown action:unlock\` to restore them.`,
          color: BRAND.danger,
          fields: result.caseNumber ? [{ name: 'Case', value: `#${result.caseNumber}`, inline: true }] : [],
        })],
        ephemeral: true,
      });
    }

    if (!settings.lockdown) {
      return deny(interaction, 'Not locked down', 'The server is not currently in lockdown.');
    }
    const confirmed = await confirmAction(interaction, {
      title: 'Lift server lockdown?',
      description: 'This restores @everyone Send Messages permissions for the channels that lockdown changed.',
      confirmLabel: 'Lift lockdown',
      danger: false,
    });
    if (!confirmed) return;

    const result = await liftLockdown(guild, { reason, actor: interaction.user });
    return interaction.followUp({
      embeds: [brandEmbed({ title: '✅ Lockdown Lifted', description: `Restored **${result.restored}** channel(s).`, color: BRAND.success })],
      ephemeral: true,
    });
  },
};
