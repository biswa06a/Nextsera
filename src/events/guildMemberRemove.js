import { Events } from 'discord.js';
import { getSettings } from '../core/db.js';
import { handleGuildMemberRemove } from '../modules/welcome/service.js';
import { createLogger } from '../logger.js';

const log = createLogger('events:guildMemberRemove');

export default {
  name: Events.GuildMemberRemove,
  async execute(member) {
    try {
      const settings = await getSettings(member.guild.id);
      await handleGuildMemberRemove(member, settings);
    } catch (err) {
      log.error('guildMemberRemove failed', { error: err.stack || err.message, memberId: member.id });
    }
  },
};
