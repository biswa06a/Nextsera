import { Events } from 'discord.js';
import { invalidateSettings } from '../core/db.js';
import { createLogger } from '../logger.js';

const log = createLogger('events:guildDelete');

export default {
  name: Events.GuildDelete,
  async execute(guild) {
    try {
      invalidateSettings(guild.id);
      log.info(`Removed from guild ${guild.name ?? guild.id}`);
    } catch (err) {
      log.error('guildDelete failed', { error: err.stack || err.message });
    }
  },
};
