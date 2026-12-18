import { Events } from 'discord.js';
import { logEvent } from '../core/logging.js';
import { truncate } from '../core/utils.js';
import { createLogger } from '../logger.js';

const log = createLogger('events:messageDelete');

export default {
  name: Events.MessageDelete,
  async execute(message) {
    try {
      if (!message.guild) return;
      if (message.author?.id === message.client.user.id) return;

      const content = message.content ? truncate(message.content, 1000) : '_No text content_';
      const attachments = message.attachments?.size ? `\n**Attachments:** ${message.attachments.size}` : '';

      await logEvent(message.guild, 'message_delete', {
        title: 'Message Deleted',
        description: `**Author:** ${message.author ? `<@${message.author.id}>` : 'Unknown'}\n**Channel:** <#${message.channelId}>\n**Content:**\n${content}${attachments}`,
        color: 0xf59e0b,
        actorId: message.author?.id ?? null,
        channelId: message.channelId,
        messageId: message.id,
        data: { content: message.content ?? null, attachments: message.attachments?.size ?? 0 },
      });
    } catch (err) {
      log.error('messageDelete failed', { error: err.stack || err.message });
    }
  },
};
