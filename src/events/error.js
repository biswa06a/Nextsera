import { Events } from 'discord.js';
import { createLogger } from '../logger.js';

const log = createLogger('events:error');

export default {
  name: Events.Error,
  execute(error) {
    log.error('Discord client error', { error: error?.stack || error?.message || String(error) });
  },
};
