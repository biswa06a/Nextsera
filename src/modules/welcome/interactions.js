import { getSettings } from '../../core/db.js';
import { registerInteraction } from '../../core/interactionRouter.js';
import { successEmbed, errorEmbed } from '../../core/embeds.js';
import { verifyMember } from './service.js';
import { createLogger } from '../../logger.js';

const log = createLogger('welcome:interactions');

export function registerWelcomeInteractions() {
  registerInteraction('verify', async (interaction) => {
    if (!interaction.isButton() || interaction.customId !== 'verify:start') return;
    try {
      const settings = await getSettings(interaction.guild.id);
      const result = await verifyMember(interaction.member, settings, { method: 'button' });
      if (!result.ok) {
        return interaction.reply({ embeds: [errorEmbed('Verification', result.reason)], ephemeral: true });
      }
      return interaction.reply({
        embeds: [successEmbed('Verified!', 'You now have full access to the server. Welcome!')],
        ephemeral: true,
      });
    } catch (err) {
      log.error('Verification button failed', { error: err.stack || err.message });
      if (!interaction.replied) {
        await interaction.reply({ embeds: [errorEmbed('Verification failed', 'Something went wrong. Please contact a staff member.')], ephemeral: true }).catch(() => {});
      }
    }
  });
}
