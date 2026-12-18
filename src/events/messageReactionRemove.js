import { Events } from 'discord.js';
import { handleReactionRole } from '../modules/roles/reactions.js';
import { createLogger } from '../logger.js';

const log = createLogger('events:messageReactionRemove');

export default {
  name: Events.MessageReactionRemove,
  async execute(reaction, user) {
    try {
      await handleReactionRole(reaction, user, false);
    } catch (err) {
      log.error('messageReactionRemove failed', { error: err.stack || err.message });
    }
  },
};
