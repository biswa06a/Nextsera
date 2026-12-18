import { Events } from 'discord.js';
import { logEvent } from '../core/logging.js';
import { createLogger } from '../logger.js';

const log = createLogger('events:guildBanRemove');

export default {
  name: Events.GuildBanRemove,
  async execute(ban) {
    try {
      if (!ban.guild) return;
      await logEvent(ban.guild, 'unban', {
        title: 'Member Unbanned',
        description: `**${ban.user.tag}** (\`${ban.user.id}\`) was unbanned.`,
        color: 0x22c55e,
        targetId: ban.user.id,
      });
    } catch (err) {
      log.error('guildBanRemove failed', { error: err.stack || err.message });
    }
  },
};
