import { Events } from 'discord.js';
import { createLogger } from '../logger.js';

const log = createLogger('events:warn');

export default {
  name: Events.Warn,
  execute(message) {
    log.warn('Discord client warning', { message });
  },
};
