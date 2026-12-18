import { getSettings } from '../../core/db.js';
import { getRoleConfigByMessage, emojiMatches, togglePanelRole } from './service.js';
import { createLogger } from '../../logger.js';

const log = createLogger('roles:reactions');

/**
 * Handle reaction add/remove for reaction role panels.
 * Returns true when the reaction belonged to a role panel.
 */
export async function handleReactionRole(reaction, user, adding) {
  try {
    if (user.bot) return false;
    if (reaction.partial) await reaction.fetch().catch(() => null);
    const message = reaction.message?.partial ? await reaction.message.fetch().catch(() => null) : reaction.message;
    if (!message?.guildId) return false;

    const config = await getRoleConfigByMessage(message.id);
    if (!config || config.type !== 'reaction' || !config.active) return false;

    const options = Array.isArray(config.options) ? config.options : [];
    const option = options.find((o) => emojiMatches(o.emoji, reaction.emoji));
    if (!option) return false;

    const guild = message.guild ?? (await message.client.guilds.fetch(message.guildId).catch(() => null));
    if (!guild) return false;
    const member = await guild.members.fetch(user.id).catch(() => null);
    if (!member) return false;

    const settings = await getSettings(guild.id);
    const has = member.roles.cache.has(option.roleId);

    if (adding && !has) {
      const result = await togglePanelRole(member, config, option.roleId, settings);
      if (!result.ok) {
        // Undo the reaction so the UI reflects reality
        await reaction.users.remove(user.id).catch(() => {});
      }
    } else if (!adding && has) {
      // Only remove roles that were granted by this panel (role is part of the menu)
      const role = guild.roles.cache.get(option.roleId);
      if (role && role.position < guild.members.me.roles.highest.position) {
        await member.roles.remove(role, 'Reaction role removed').catch(() => {});
      }
    }
    return true;
  } catch (err) {
    log.warn('Reaction role handling failed', { error: err.message });
    return false;
  }
}
