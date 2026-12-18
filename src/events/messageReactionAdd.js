import { Events } from 'discord.js';
import { handleReactionRole } from '../modules/roles/reactions.js';
import { createLogger } from '../logger.js';

const log = createLogger('events:messageReactionAdd');

export default {
  name: Events.MessageReactionAdd,
  async execute(reaction, user) {
    try {
      await handleReactionRole(reaction, user, true);
    } catch (err) {
      log.error('messageReactionAdd failed', { error: err.stack || err.message });
    }
  },
};
