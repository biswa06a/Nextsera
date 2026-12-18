import { Events } from 'discord.js';
import { getSettings, upsertUser } from '../core/db.js';
import { handleGuildMemberAdd } from '../modules/welcome/service.js';
import { handleMemberJoin } from '../modules/automod/service.js';
import { createLogger } from '../logger.js';

const log = createLogger('events:guildMemberAdd');

export default {
  name: Events.GuildMemberAdd,
  async execute(member) {
    try {
      await upsertUser(member.user);
      const settings = await getSettings(member.guild.id);
      await handleGuildMemberAdd(member, settings);
      await handleMemberJoin(member, settings);
    } catch (err) {
      log.error('guildMemberAdd failed', { error: err.stack || err.message, memberId: member.id });
    }
  },
};
