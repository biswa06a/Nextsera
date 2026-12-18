import { Events } from 'discord.js';
import { logEvent } from '../core/logging.js';
import { createLogger } from '../logger.js';

const log = createLogger('events:guildBanAdd');

export default {
  name: Events.GuildBanAdd,
  async execute(ban) {
    try {
      if (!ban.guild) return;
      await logEvent(ban.guild, 'ban', {
        title: 'Member Banned',
        description: `**${ban.user.tag}** (\`${ban.user.id}\`) was banned.${ban.reason ? `\n**Reason:** ${ban.reason}` : ''}`,
        color: 0xef4444,
        targetId: ban.user.id,
        data: { reason: ban.reason ?? null },
      });
    } catch (err) {
      log.error('guildBanAdd failed', { error: err.stack || err.message });
    }
  },
};
