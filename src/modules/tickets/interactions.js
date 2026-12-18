import { registerInteraction } from '../../core/interactionRouter.js';
import { successEmbed, errorEmbed } from '../../core/embeds.js';
import {
  getTicketConfig,
  isTicketStaff,
  createTicket,
  getTicketById,
  claimTicket,
  closeTicket,
  reopenTicket,
  deleteTicket,
} from './service.js';
import { createLogger } from '../../logger.js';

const log = createLogger('tickets:interactions');

async function loadTicket(interaction) {
  const parts = interaction.customId.split(':');
  const ticketId = parts[2];
  const ticket = await getTicketById(ticketId);
  if (!ticket || ticket.guildId !== interaction.guildId) return null;
  return ticket;
}

export function registerTicketInteractions() {
  // Open a ticket from the panel (button or dropdown)
  registerInteraction('ticket:open', async (interaction) => {
    if (!interaction.isButton() && !interaction.isStringSelectMenu()) return;
    try {
      const config = await getTicketConfig(interaction.guildId);
      const categoryKey = interaction.isStringSelectMenu() ? interaction.values[0] : null;

      await interaction.deferReply({ ephemeral: true });
      const result = await createTicket({
        guild: interaction.guild,
        member: interaction.member,
        categoryKey,
        config,
      });

      if (!result.ok) {
        return interaction.editReply({ embeds: [errorEmbed(result.existing ? 'Ticket already open' : 'Could not open ticket', result.reason)] });
      }
      return interaction.editReply({
        embeds: [successEmbed('Ticket opened', `Your ticket is ready: <#${result.channel.id}>`)],
      });
    } catch (err) {
      log.error('Ticket open failed', { error: err.stack || err.message });
      if (interaction.deferred && !interaction.replied) {
        await interaction.editReply({ embeds: [errorEmbed('Error', 'Could not open a ticket. Please try again.')] }).catch(() => {});
      } else if (!interaction.replied) {
        await interaction.reply({ embeds: [errorEmbed('Error', 'Could not open a ticket. Please try again.')], ephemeral: true }).catch(() => {});
      }
    }
  });

  // Claim
  registerInteraction('ticket:claim', async (interaction) => {
    if (!interaction.isButton()) return;
    try {
      const ticket = await loadTicket(interaction);
      if (!ticket) return interaction.reply({ embeds: [errorEmbed('Ticket not found', 'This ticket no longer exists.')], ephemeral: true });

      const config = await getTicketConfig(interaction.guildId);
      if (!isTicketStaff(interaction.member, config)) {
        return interaction.reply({ embeds: [errorEmbed('Permission denied', 'Only ticket staff can claim tickets.')], ephemeral: true });
      }

      const result = await claimTicket(ticket, interaction.member);
      if (!result.ok) return interaction.reply({ embeds: [errorEmbed('Could not claim', result.reason)], ephemeral: true });

      return interaction.reply({
        embeds: [successEmbed('Ticket claimed', `Ticket #${ticket.ticketNumber} is now claimed by <@${interaction.user.id}>.`)],
      });
    } catch (err) {
      log.error('Ticket claim failed', { error: err.stack || err.message });
      if (!interaction.replied && !interaction.deferred) {
        await interaction.reply({ embeds: [errorEmbed('Error', 'Could not claim the ticket.')], ephemeral: true }).catch(() => {});
      }
    }
  });

  // Close
  registerInteraction('ticket:close', async (interaction) => {
    if (!interaction.isButton()) return;
    try {
      const ticket = await loadTicket(interaction);
      if (!ticket) return interaction.reply({ embeds: [errorEmbed('Ticket not found', 'This ticket no longer exists.')], ephemeral: true });

      const config = await getTicketConfig(interaction.guildId);
      const isStaff = isTicketStaff(interaction.member, config);
      const isOwner = ticket.userId === interaction.user.id;
      if (!isStaff && !isOwner) {
        return interaction.reply({ embeds: [errorEmbed('Permission denied', 'Only ticket staff or the ticket owner can close this ticket.')], ephemeral: true });
      }

      await interaction.deferReply();
      const result = await closeTicket({
        ticket,
        guild: interaction.guild,
        closedBy: interaction.user.id,
        channel: interaction.channel,
        config,
      });
      if (!result.ok) return interaction.editReply({ embeds: [errorEmbed('Could not close', result.reason)] });
      return interaction.editReply({ embeds: [successEmbed('Ticket closed', `Ticket #${ticket.ticketNumber} has been closed.`)] });
    } catch (err) {
      log.error('Ticket close failed', { error: err.stack || err.message });
      if (interaction.deferred && !interaction.replied) {
        await interaction.editReply({ embeds: [errorEmbed('Error', 'Could not close the ticket.')] }).catch(() => {});
      } else if (!interaction.replied) {
        await interaction.reply({ embeds: [errorEmbed('Error', 'Could not close the ticket.')], ephemeral: true }).catch(() => {});
      }
    }
  });

  // Reopen
  registerInteraction('ticket:reopen', async (interaction) => {
    if (!interaction.isButton()) return;
    try {
      const ticket = await loadTicket(interaction);
      if (!ticket) return interaction.reply({ embeds: [errorEmbed('Ticket not found', 'This ticket no longer exists.')], ephemeral: true });

      const config = await getTicketConfig(interaction.guildId);
      if (!isTicketStaff(interaction.member, config)) {
        return interaction.reply({ embeds: [errorEmbed('Permission denied', 'Only ticket staff can reopen tickets.')], ephemeral: true });
      }

      const result = await reopenTicket(ticket, { reopenedBy: interaction.user.id, guild: interaction.guild });
      if (!result.ok) return interaction.reply({ embeds: [errorEmbed('Could not reopen', result.reason)], ephemeral: true });
      return interaction.reply({ embeds: [successEmbed('Ticket reopened', `Ticket #${ticket.ticketNumber} is open again.`)] });
    } catch (err) {
      log.error('Ticket reopen failed', { error: err.stack || err.message });
      if (!interaction.replied && !interaction.deferred) {
        await interaction.reply({ embeds: [errorEmbed('Error', 'Could not reopen the ticket.')], ephemeral: true }).catch(() => {});
      }
    }
  });

  // Delete
  registerInteraction('ticket:delete', async (interaction) => {
    if (!interaction.isButton()) return;
    try {
      const ticket = await loadTicket(interaction);
      if (!ticket) return interaction.reply({ embeds: [errorEmbed('Ticket not found', 'This ticket no longer exists.')], ephemeral: true });

      const config = await getTicketConfig(interaction.guildId);
      if (!isTicketStaff(interaction.member, config)) {
        return interaction.reply({ embeds: [errorEmbed('Permission denied', 'Only ticket staff can delete tickets.')], ephemeral: true });
      }

      await interaction.reply({ embeds: [successEmbed('Deleting ticket', `Ticket #${ticket.ticketNumber} will be deleted.`)] });
      await deleteTicket({ ticket, guild: interaction.guild, deletedBy: interaction.user.id });
    } catch (err) {
      log.error('Ticket delete failed', { error: err.stack || err.message });
      if (!interaction.replied && !interaction.deferred) {
        await interaction.reply({ embeds: [errorEmbed('Error', 'Could not delete the ticket.')], ephemeral: true }).catch(() => {});
      }
    }
  });
}
