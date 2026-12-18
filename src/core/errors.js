import { errorEmbed } from './embeds.js';
import { createLogger } from '../logger.js';

const log = createLogger('errors');

/** Reply to an interaction with a friendly error, respecting its state. */
export async function respondError(interaction, message) {
  const payload = { embeds: [errorEmbed('Something went wrong', message)], ephemeral: true };
  try {
    if (interaction.deferred && !interaction.replied) await interaction.followUp(payload);
    else if (interaction.replied) await interaction.followUp(payload);
    else await interaction.reply(payload);
  } catch {
    /* interaction expired — nothing else we can do */
  }
}

/** Central error handler for command/component execution. */
export async function handleInteractionError(error, interaction, context = 'interaction') {
  log.error(`Error in ${context}`, {
    error: error?.stack || error?.message || String(error),
    command: interaction?.commandName,
    customId: interaction?.customId,
  });

  const isDiscordApiError = Boolean(error?.code && error?.status);
  const message = isDiscordApiError
    ? `Discord rejected the action (${error.code}: ${error.message}). Check my permissions and role position.`
    : 'An unexpected error occurred. The issue has been logged.';

  if (interaction?.isRepliable?.()) await respondError(interaction, message);
}
