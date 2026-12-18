import { Events } from 'discord.js';
import { logEvent } from '../core/logging.js';
import { createLogger } from '../logger.js';

const log = createLogger('events:channelDelete');

export default {
  name: Events.ChannelDelete,
  async execute(channel) {
    try {
      if (!channel.guild) return;
      await logEvent(channel.guild, 'channel_delete', {
        title: 'Channel Deleted',
        description: `**${channel.name}** (\`${channel.id}\`) was deleted.\n**Type:** ${channel.type}`,
        color: 0xef4444,
        channelId: channel.id,
        data: { name: channel.name, type: channel.type },
      });
    } catch (err) {
      log.error('channelDelete failed', { error: err.stack || err.message });
    }
  },
};
