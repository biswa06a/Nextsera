import { errorEmbed } from '../../core/embeds.js';
import { hasModeratorAccess } from '../../core/permissions.js';

/** Reply with an ephemeral error. */
export async function deny(interaction, title, description) {
  const payload = { embeds: [errorEmbed(title, description)], ephemeral: true };
  if (interaction.deferred && !interaction.replied) return interaction.followUp(payload);
  if (interaction.replied) return interaction.followUp(payload);
  return interaction.reply(payload);
}

/**
 * Validate moderator access. Replies with an error and returns false when
 * the invoking member is not allowed.
 */
export async function requireMod(interaction, settings, permission) {
  const member = interaction.member;
  if (!member) {
    await deny(interaction, 'Server only', 'This command can only be used inside a server.');
    return false;
  }
  if (!hasModeratorAccess(member, settings, permission)) {
    await deny(
      interaction,
      'Permission denied',
      'You do not have permission to use this command. You need the relevant Discord permission or a configured moderator role.',
    );
    return false;
  }
  return true;
}

/** Validate that the bot itself holds a permission. */
export async function requireBotPermission(interaction, permission, label) {
  const me = interaction.guild?.members?.me;
  if (!me?.permissions?.has(permission)) {
    await deny(interaction, 'Missing bot permission', `I need the **${label}** permission to do that.`);
    return false;
  }
  return true;
}

/** Resolve an optional channel option, falling back to the current channel. */
export function resolveChannel(interaction, optionName = 'channel') {
  return interaction.options.getChannel(optionName) ?? interaction.channel;
}
