import { Events } from 'discord.js';
import { ensureGuild, getSettings } from '../core/db.js';
import { createLogger } from '../logger.js';

const log = createLogger('events:guildCreate');

export default {
  name: Events.GuildCreate,
  async execute(guild) {
    try {
      await ensureGuild(guild);
      await getSettings(guild.id);
      log.info(`Joined guild ${guild.name} (${guild.id}) with ${guild.memberCount} members`);
    } catch (err) {
      log.error('guildCreate failed', { error: err.stack || err.message, guildId: guild.id });
    }
  },
};
