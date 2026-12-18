import { Events } from 'discord.js';
import { logEvent } from '../core/logging.js';
import { truncate } from '../core/utils.js';
import { createLogger } from '../logger.js';

const log = createLogger('events:messageUpdate');

export default {
  name: Events.MessageUpdate,
  async execute(oldMessage, newMessage) {
    try {
      if (!newMessage.guild) return;
      if (newMessage.author?.bot) return;

      const oldContent = oldMessage.content ?? null;
      const newContent = newMessage.content ?? null;
      if (oldContent === newContent) return;

      const before = oldContent ? truncate(oldContent, 900) : '_No text content_';
      const after = newContent ? truncate(newContent, 900) : '_No text content_';

      await logEvent(newMessage.guild, 'message_edit', {
        title: 'Message Edited',
        description: `**Author:** ${newMessage.author ? `<@${newMessage.author.id}>` : 'Unknown'}\n**Channel:** <#${newMessage.channelId}>\n**Before:**\n${before}\n**After:**\n${after}`,
        color: 0x3b82f6,
        actorId: newMessage.author?.id ?? null,
        channelId: newMessage.channelId,
        messageId: newMessage.id,
        data: { before: oldContent, after: newContent },
      });
    } catch (err) {
      log.error('messageUpdate failed', { error: err.stack || err.message });
    }
  },
};
