import { getSettings } from '../../core/db.js';
import { registerInteraction } from '../../core/interactionRouter.js';
import { successEmbed, errorEmbed } from '../../core/embeds.js';
import { getRoleConfigById, togglePanelRole, applyMenuSelection } from './service.js';
import { createLogger } from '../../logger.js';

const log = createLogger('roles:interactions');

export function registerRoleInteractions() {
  registerInteraction('role:button', async (interaction) => {
    if (!interaction.isButton()) return;
    try {
      const [, , configId, roleId] = interaction.customId.split(':');
      const config = await getRoleConfigById(configId);
      if (!config || !config.active || config.guildId !== interaction.guildId) {
        return interaction.reply({ embeds: [errorEmbed('Role menu unavailable', 'This role menu is no longer active.')], ephemeral: true });
      }
      const settings = await getSettings(interaction.guild.id);
      const result = await togglePanelRole(interaction.member, config, roleId, settings);
      if (!result.ok) {
        return interaction.reply({ embeds: [errorEmbed('Could not update roles', result.reason)], ephemeral: true });
      }
      return interaction.reply({
        embeds: [
          successEmbed(
            result.added ? 'Role added' : 'Role removed',
            result.added ? `You now have <@&${roleId}>.` : `Removed <@&${roleId}>.`,
          ),
        ],
        ephemeral: true,
      });
    } catch (err) {
      log.error('Role button failed', { error: err.stack || err.message });
      if (!interaction.replied && !interaction.deferred) {
        await interaction.reply({ embeds: [errorEmbed('Error', 'Could not update your roles. Please try again.')], ephemeral: true }).catch(() => {});
      }
    }
  });

  registerInteraction('role:select', async (interaction) => {
    if (!interaction.isStringSelectMenu()) return;
    try {
      const [, , configId] = interaction.customId.split(':');
      const config = await getRoleConfigById(configId);
      if (!config || !config.active || config.guildId !== interaction.guildId) {
        return interaction.reply({ embeds: [errorEmbed('Role menu unavailable', 'This role menu is no longer active.')], ephemeral: true });
      }
      const settings = await getSettings(interaction.guild.id);
      const result = await applyMenuSelection(interaction.member, config, interaction.values, settings);
      if (!result.ok) {
        return interaction.reply({ embeds: [errorEmbed('Could not update roles', result.reason)], ephemeral: true });
      }
      const parts = [];
      if (result.added.length) parts.push(`Added: ${result.added.map((id) => `<@&${id}>`).join(', ')}`);
      if (result.removed.length) parts.push(`Removed: ${result.removed.map((id) => `<@&${id}>`).join(', ')}`);
      return interaction.reply({
        embeds: [successEmbed('Roles updated', parts.join('\n') || 'No changes were needed.')],
        ephemeral: true,
      });
    } catch (err) {
      log.error('Role select failed', { error: err.stack || err.message });
      if (!interaction.replied && !interaction.deferred) {
        await interaction.reply({ embeds: [errorEmbed('Error', 'Could not update your roles. Please try again.')], ephemeral: true }).catch(() => {});
      }
    }
  });
}
