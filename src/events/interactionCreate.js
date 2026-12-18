import { Events } from 'discord.js';
import { dispatchInteraction } from '../core/interactionRouter.js';
import { handleInteractionError } from '../core/errors.js';
import { createLogger } from '../logger.js';

const log = createLogger('events:interactionCreate');

export default {
  name: Events.InteractionCreate,
  async execute(interaction) {
    // Autocomplete
    if (interaction.isAutocomplete()) {
      const command = interaction.client.commands.get(interaction.commandName);
      if (!command?.autocomplete) return;
      try {
        await command.autocomplete(interaction);
      } catch (err) {
        log.warn('Autocomplete failed', { command: interaction.commandName, error: err.message });
        await interaction.respond([]).catch(() => {});
      }
      return;
    }

    // Slash commands
    if (interaction.isChatInputCommand()) {
      const command = interaction.client.commands.get(interaction.commandName);
      if (!command) {
        log.warn('Unknown command invoked', { command: interaction.commandName });
        return;
      }
      try {
        await command.execute(interaction);
      } catch (err) {
        await handleInteractionError(err, interaction, `command /${interaction.commandName}`);
      }
      return;
    }

    // Components and modals
    if (interaction.isButton() || interaction.isAnySelectMenu?.() || interaction.isModalSubmit()) {
      try {
        const handled = await dispatchInteraction(interaction);
        if (!handled) {
          log.debug('Unhandled component interaction', { customId: interaction.customId });
          if (!interaction.replied && !interaction.deferred) {
            await interaction.reply({ content: 'This interaction is no longer available.', ephemeral: true }).catch(() => {});
          }
        }
      } catch (err) {
        await handleInteractionError(err, interaction, `component ${interaction.customId}`);
      }
    }
  },
};
