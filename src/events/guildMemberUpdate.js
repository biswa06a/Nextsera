import { Events } from 'discord.js';
import { logEvent } from '../core/logging.js';
import { createLogger } from '../logger.js';

const log = createLogger('events:guildMemberUpdate');

export default {
  name: Events.GuildMemberUpdate,
  async execute(oldMember, newMember) {
    try {
      const added = newMember.roles.cache.filter((r) => !oldMember.roles.cache.has(r.id));
      const removed = oldMember.roles.cache.filter((r) => !newMember.roles.cache.has(r.id));
      if (!added.size && !removed.size) return;

      const parts = [];
      if (added.size) parts.push(`**Added:** ${added.map((r) => `<@&${r.id}>`).join(', ')}`);
      if (removed.size) parts.push(`**Removed:** ${removed.map((r) => `<@&${r.id}>`).join(', ')}`);

      await logEvent(newMember.guild, 'role_change', {
        title: 'Member Roles Updated',
        description: `**${newMember.user.tag}** (\`${newMember.id}\`)\n${parts.join('\n')}`,
        color: 0x3b82f6,
        targetId: newMember.id,
        data: {
          added: added.map((r) => r.id),
          removed: removed.map((r) => r.id),
        },
      });
    } catch (err) {
      log.error('guildMemberUpdate failed', { error: err.stack || err.message });
    }
  },
};
