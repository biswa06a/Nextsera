import { prisma } from '../../core/db.js';
import { registerInteraction } from '../../core/interactionRouter.js';
import { successEmbed, errorEmbed } from '../../core/embeds.js';
import { enterGiveaway, leaveGiveaway } from './service.js';
import { createLogger } from '../../logger.js';

const log = createLogger('giveaways:interactions');

async function loadGiveaway(interaction) {
  const [, , giveawayId] = interaction.customId.split(':');
  const giveaway = await prisma.giveaway.findUnique({ where: { id: giveawayId } });
  if (!giveaway || giveaway.guildId !== interaction.guildId) return null;
  return giveaway;
}

export function registerGiveawayInteractions() {
  registerInteraction('giveaway:enter', async (interaction) => {
    if (!interaction.isButton()) return;
    try {
      const giveaway = await loadGiveaway(interaction);
      if (!giveaway) {
        return interaction.reply({ embeds: [errorEmbed('Giveaway unavailable', 'This giveaway no longer exists.')], ephemeral: true });
      }
      if (giveaway.status !== 'active') {
        return interaction.reply({ embeds: [errorEmbed('Giveaway ended', 'This giveaway has already ended.')], ephemeral: true });
      }

      const result = await enterGiveaway(interaction.member, giveaway);
      if (!result.ok) {
        return interaction.reply({
          embeds: [errorEmbed(result.alreadyEntered ? 'Already entered' : 'Cannot enter', result.reason)],
          ephemeral: true,
        });
      }
      return interaction.reply({
        embeds: [successEmbed('Entry confirmed', `You are entered to win **${giveaway.prize}**! Good luck 🍀\nEntries: **${result.entryCount}**`)],
        ephemeral: true,
      });
    } catch (err) {
      log.error('Giveaway enter failed', { error: err.stack || err.message });
      if (!interaction.replied && !interaction.deferred) {
        await interaction.reply({ embeds: [errorEmbed('Error', 'Could not enter the giveaway. Please try again.')], ephemeral: true }).catch(() => {});
      }
    }
  });

  registerInteraction('giveaway:leave', async (interaction) => {
    if (!interaction.isButton()) return;
    try {
      const giveaway = await loadGiveaway(interaction);
      if (!giveaway) {
        return interaction.reply({ embeds: [errorEmbed('Giveaway unavailable', 'This giveaway no longer exists.')], ephemeral: true });
      }
      if (giveaway.status !== 'active') {
        return interaction.reply({ embeds: [errorEmbed('Giveaway ended', 'This giveaway has already ended.')], ephemeral: true });
      }

      const result = await leaveGiveaway(interaction.member, giveaway);
      if (!result.ok) {
        return interaction.reply({ embeds: [errorEmbed('Not entered', result.reason)], ephemeral: true });
      }
      return interaction.reply({
        embeds: [successEmbed('Entry removed', `You have left the giveaway for **${giveaway.prize}**.`)],
        ephemeral: true,
      });
    } catch (err) {
      log.error('Giveaway leave failed', { error: err.stack || err.message });
      if (!interaction.replied && !interaction.deferred) {
        await interaction.reply({ embeds: [errorEmbed('Error', 'Could not leave the giveaway. Please try again.')], ephemeral: true }).catch(() => {});
      }
    }
  });
}
