import { Events } from 'discord.js';
import { logEvent } from '../core/logging.js';
import { createLogger } from '../logger.js';

const log = createLogger('events:channelCreate');

export default {
  name: Events.ChannelCreate,
  async execute(channel) {
    try {
      if (!channel.guild) return;
      await logEvent(channel.guild, 'channel_create', {
        title: 'Channel Created',
        description: `**${channel.name}** (\`${channel.id}\`) was created.\n**Type:** ${channel.type}`,
        color: 0x22c55e,
        channelId: channel.id,
        data: { name: channel.name, type: channel.type, parentId: channel.parentId ?? null },
      });
    } catch (err) {
      log.error('channelCreate failed', { error: err.stack || err.message });
    }
  },
};
