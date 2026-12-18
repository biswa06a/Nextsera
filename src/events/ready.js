import { Events, ActivityType } from 'discord.js';
import { createLogger } from '../logger.js';
import { ensureGuild } from '../core/db.js';

const log = createLogger('ready');

export default {
  name: Events.ClientReady,
  once: true,
  async execute(client) {
    log.info(`Logged in as ${client.user.tag} (${client.user.id})`);
    log.info(`Serving ${client.guilds.cache.size} guild(s) with ${client.commands?.size ?? 0} command(s)`);

    try {
      client.user.setPresence({
        activities: [{ name: '/help • NEXT\'S ERA', type: ActivityType.Watching }],
        status: 'online',
      });
    } catch (err) {
      log.warn('Could not set presence', { error: err.message });
    }

    // Make sure every guild has a database row.
    for (const guild of client.guilds.cache.values()) {
      await ensureGuild(guild);
    }

    // Run one scheduler tick shortly after startup so missed timers are caught up.
    if (client.runSchedulerTick) {
      setTimeout(() => {
        client.runSchedulerTick().catch((err) => log.warn('Startup scheduler tick failed', { error: err.message }));
      }, 5000);
    }
  },
};
