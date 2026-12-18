import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ComponentType } from 'discord.js';
import { brandEmbed, BRAND } from './embeds.js';

/**
 * Ask the invoking user to confirm a destructive action with buttons.
 * Returns true only when they click confirm within the timeout.
 */
export async function confirmAction(interaction, {
  title = 'Confirm action',
  description = 'Are you sure you want to continue?',
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  danger = true,
  timeout = 30_000,
} = {}) {
  const yesId = `confirm:yes:${interaction.id}`;
  const noId = `confirm:no:${interaction.id}`;

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(yesId)
      .setLabel(confirmLabel)
      .setStyle(danger ? ButtonStyle.Danger : ButtonStyle.Success),
    new ButtonBuilder().setCustomId(noId).setLabel(cancelLabel).setStyle(ButtonStyle.Secondary),
  );

  const embed = brandEmbed({ title, description, color: danger ? BRAND.danger : BRAND.accent });
  const payload = { embeds: [embed], components: [row], ephemeral: true, fetchReply: true };

  let message;
  try {
    if (interaction.deferred || interaction.replied) message = await interaction.followUp(payload);
    else message = await interaction.reply(payload);
  } catch {
    return false;
  }

  try {
    const click = await message.awaitMessageComponent({
      componentType: ComponentType.Button,
      filter: (i) => i.user.id === interaction.user.id && (i.customId === yesId || i.customId === noId),
      time: timeout,
    });

    const confirmed = click.customId === yesId;
    await click.update({
      embeds: [
        brandEmbed({
          title,
          description: confirmed ? 'Confirmed.' : 'Cancelled.',
          color: confirmed ? BRAND.success : BRAND.neutral,
        }),
      ],
      components: [],
    });
    return confirmed;
  } catch {
    try {
      await interaction.editReply({
        embeds: [brandEmbed({ title, description: 'Confirmation timed out — action cancelled.', color: BRAND.neutral })],
        components: [],
      });
    } catch {
      /* ignore */
    }
    return false;
  }
}
