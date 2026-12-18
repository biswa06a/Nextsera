import { registerInteraction } from '../../core/interactionRouter.js';
import { buildHelpPages, buildHelpPayload } from './help.js';
import { createLogger } from '../../logger.js';

const log = createLogger('utility:interactions');

export function registerUtilityInteractions() {
  registerInteraction('help:page', async (interaction) => {
    if (!interaction.isButton()) return;
    try {
      const [, , indexRaw] = interaction.customId.split(':');
      const index = Number.parseInt(indexRaw, 10) || 0;
      const pages = buildHelpPages(interaction.client.commands);
      return interaction.update(buildHelpPayload(pages, index));
    } catch (err) {
      log.error('Help navigation failed', { error: err.stack || err.message });
    }
  });
}
