import { Events } from 'discord.js';
import { getSettings } from '../core/db.js';
import { handleMessage } from '../modules/automod/service.js';
import { createLogger } from '../logger.js';

const log = createLogger('events:messageCreate');

export default {
  name: Events.MessageCreate,
  async execute(message) {
    try {
      if (!message.guild || message.author?.bot || message.system) return;
      const settings = await getSettings(message.guild.id);
      if (!settings.modules?.automod || !settings.automod?.enabled) return;
      await handleMessage(message, settings);
    } catch (err) {
      log.error('messageCreate failed', { error: err.stack || err.message });
    }
  },
};
