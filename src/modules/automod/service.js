import { PermissionFlagsBits } from 'discord.js';
import { createCase, prisma } from '../../core/db.js';
import { logEvent } from '../../core/logging.js';
import { BRAND } from '../../core/embeds.js';
import { formatDuration } from '../../core/utils.js';
import { applyWarning, dmUser } from '../moderation/service.js';
import { lockdownGuild } from '../moderation/lockdownService.js';
import {
  checkSpam,
  checkDuplicate,
  countMentions,
  findInvite,
  findBadWord,
  isNewAccount,
  accountAgeDays,
} from './detector.js';
import { createLogger } from '../../logger.js';

const log = createLogger('automod');

// ── In-memory sliding windows (cheap, per-process; restart-safe by design
//    because they only influence short-term detection) ──────────────────
const messageTimes = new Map(); // `${guildId}:${userId}` -> number[]
const duplicateWindows = new Map(); // `${guildId}:${userId}` -> Map<fingerprint, number[]>
const offenses = new Map(); // `${guildId}:${userId}` -> { count, firstAt, lastAt }
const joinTimes = new Map(); // guildId -> number[]
const raidAlertAt = new Map(); // guildId -> timestamp

function pruneMap(map, max = 5000) {
  if (map.size <= max) return;
  const excess = map.size - max;
  let i = 0;
  for (const key of map.keys()) {
    map.delete(key);
    if (++i >= excess) break;
  }
}

export function resetAutomodState() {
  messageTimes.clear();
  duplicateWindows.clear();
  offenses.clear();
  joinTimes.clear();
  raidAlertAt.clear();
}

/** Members who should never be auto-moderated. */
export function isExempt(member, channelId, cfg) {
  if (!member) return true;
  if (member.id === member.guild?.ownerId) return true;
  if (member.permissions?.has?.(PermissionFlagsBits.Administrator)) return true;
  if (member.permissions?.has?.(PermissionFlagsBits.ManageMessages)) return true;
  const roleIds = cfg.exemptRoleIds || [];
  if (roleIds.length && member.roles?.cache && roleIds.some((id) => member.roles.cache.has(id))) return true;
  if ((cfg.exemptChannelIds || []).includes(channelId)) return true;
  return false;
}

function recordOffense(guildId, userId, escalation) {
  const key = `${guildId}:${userId}`;
  const now = Date.now();
  const windowMs = (escalation.windowMinutes || 30) * 60_000;
  const entry = offenses.get(key);
  if (!entry || now - entry.lastAt > windowMs) {
    offenses.set(key, { count: 1, firstAt: now, lastAt: now });
    pruneMap(offenses);
    return 1;
  }
  entry.count += 1;
  entry.lastAt = now;
  return entry.count;
}

/**
 * Evaluate a message against all enabled rules. Returns the first violation
 * found (highest priority) or null.
 */
export function detectViolations(message, cfg, state = { messageTimes, duplicateWindows }) {
  const now = Date.now();
  const content = message.content || '';
  const guildId = message.guildId ?? message.guild?.id;
  const userId = message.author?.id ?? message.authorId;
  const key = `${guildId}:${userId}`;
  const violations = [];

  if (cfg.antiSpam?.enabled) {
    const times = state.messageTimes.get(key) || [];
    const { spam, count } = checkSpam(times, now, cfg.antiSpam);
    if (spam) {
      state.messageTimes.set(key, []); // reset window after a hit
      violations.push({
        rule: 'antiSpam',
        reason: `Sending messages too quickly (${count} in ${cfg.antiSpam.windowSeconds}s)`,
        action: cfg.antiSpam.action,
      });
    } else {
      state.messageTimes.set(key, times);
      pruneMap(state.messageTimes);
    }
  }

  if (cfg.duplicateMessages?.enabled && content.trim().length >= 4) {
    const recent = state.duplicateWindows.get(key) || new Map();
    const { duplicate, count } = checkDuplicate(recent, content, now, cfg.duplicateMessages);
    if (duplicate) {
      recent.clear(); // reset after a hit
      violations.push({
        rule: 'duplicateMessages',
        reason: `Repeated message ${count} times in ${cfg.duplicateMessages.windowSeconds}s`,
        action: cfg.duplicateMessages.action,
      });
    }
    state.duplicateWindows.set(key, recent);
    pruneMap(state.duplicateWindows);
  }

  if (cfg.mentions?.enabled) {
    const mentions = countMentions({
      content,
      mentionCount: message.mentions?.users?.size ?? 0,
      roleMentionCount: message.mentions?.roles?.size ?? 0,
    });
    if (mentions > cfg.mentions.maxMentions) {
      violations.push({
        rule: 'mentions',
        reason: `Excessive mentions (${mentions} > ${cfg.mentions.maxMentions})`,
        action: cfg.mentions.action,
      });
    }
  }

  if (cfg.invites?.enabled) {
    const code = findInvite(content, cfg.allowedDomains);
    if (code) {
      violations.push({ rule: 'invites', reason: 'Posted a Discord invite link', action: cfg.invites.action });
    }
  }

  if (cfg.badWords?.enabled && cfg.badWords.words?.length) {
    const word = findBadWord(content, cfg.badWords.words);
    if (word) {
      violations.push({ rule: 'badWords', reason: `Used a blocked word (\`${word}\`)`, action: cfg.badWords.action });
    }
  }

  return violations[0] ?? null;
}

/**
 * Apply the configured action for a violation, with escalation.
 * Never bans automatically.
 */
export async function handleViolation(message, settings, violation) {
  const cfg = settings.automod;
  const guild = message.guild;
  const member = message.member;
  const action = violation.action;

  if (action !== 'notify') {
    try {
      await message.delete();
    } catch (err) {
      log.debug('Could not delete automod message', { error: err.message });
    }
  }

  const offenseCount = recordOffense(guild.id, member.id, cfg.escalation || {});
  let applied = action;
  if (action === 'delete') {
    if (offenseCount >= (cfg.escalation?.timeoutAfter ?? 4)) applied = 'timeout';
    else if (offenseCount >= (cfg.escalation?.warnAfter ?? 2)) applied = 'warn';
  }

  const outcome = { rule: violation.rule, action: applied, offenseCount, reason: violation.reason };

  try {
    if (applied === 'warn') {
      const result = await applyWarning({
        guild,
        targetUser: message.author,
        targetMember: member,
        moderator: message.client.user,
        reason: `[AutoMod: ${violation.rule}] ${violation.reason}`,
        source: 'automod',
        settings,
      });
      outcome.caseNumber = result.modCase.caseNumber;
    } else if (applied === 'timeout') {
      const seconds = Math.min(Math.max(cfg.escalation?.timeoutSeconds ?? 600, 60), 28 * 24 * 3600);
      const reason = `[AutoMod: ${violation.rule}] ${violation.reason}`;
      await member.timeout(seconds * 1000, reason);
      const expiresAt = new Date(Date.now() + seconds * 1000);
      const modCase = await createCase({
        guildId: guild.id,
        type: 'timeout',
        targetId: member.id,
        targetTag: message.author.tag,
        moderatorId: message.client.user.id,
        moderatorTag: 'AutoMod',
        reason,
        durationSeconds: seconds,
        expiresAt,
        metadata: { source: 'automod', rule: violation.rule },
      });
      await prisma.temporaryPunishment.create({
        data: { guildId: guild.id, userId: member.id, type: 'timeout', caseId: modCase.id, reason, expiresAt },
      });
      outcome.caseNumber = modCase.caseNumber;
      outcome.durationSeconds = seconds;
      await dmUser(message.author, `You were timed out in **${guild.name}** for ${formatDuration(seconds)}.\n**Reason:** ${reason}`);
    }
  } catch (err) {
    outcome.error = err.message;
    log.warn('Failed to apply automod action', { rule: violation.rule, action: applied, error: err.message });
  }

  await logEvent(guild, 'automod', {
    title: `AutoMod • ${violation.rule}`,
    description: `**${message.author.tag}** triggered \`${violation.rule}\` in <#${message.channel.id}>.\n**Reason:** ${violation.reason}\n**Action:** ${applied}${outcome.caseNumber ? ` • Case #${outcome.caseNumber}` : ''}`,
    color: BRAND.warning,
    actorId: message.author.id,
    targetId: message.author.id,
    channelId: message.channel.id,
    messageId: message.id,
    data: {
      rule: violation.rule,
      action: applied,
      offenseCount,
      content: (message.content || '').slice(0, 300),
    },
  });

  return outcome;
}

/** Entry point from the messageCreate event. */
export async function handleMessage(message, settings) {
  try {
    if (!settings?.modules?.automod) return null;
    const cfg = settings.automod;
    if (!cfg?.enabled) return null;
    if (!message.guild || !message.member || message.author?.bot) return null;
    if (message.system) return null;
    if (isExempt(message.member, message.channel.id, cfg)) return null;

    const violation = detectViolations(message, cfg);
    if (!violation) return null;
    return await handleViolation(message, settings, violation);
  } catch (err) {
    log.error('handleMessage failed', { error: err.stack || err.message });
    return null;
  }
}

/**
 * Entry point from guildMemberAdd: raid detection + new account restrictions.
 */
export async function handleMemberJoin(member, settings) {
  const guild = member.guild;
  const cfg = settings.automod;
  if (!settings?.modules?.automod || !cfg?.enabled) return;

  const now = Date.now();

  // ── Raid detection ────────────────────────────────────────────────
  if (cfg.raid?.enabled) {
    const recent = (joinTimes.get(guild.id) || []).filter((t) => now - t < 60_000);
    recent.push(now);
    joinTimes.set(guild.id, recent);

    if (recent.length >= cfg.raid.joinsPerMinute) {
      const lastAlert = raidAlertAt.get(guild.id) || 0;
      if (now - lastAlert > 5 * 60_000) {
        raidAlertAt.set(guild.id, now);
        await logEvent(guild, 'automod', {
          title: '⚠️ Possible raid detected',
          description: `**${recent.length}** members joined in the last 60 seconds.`,
          color: BRAND.danger,
          data: { joins: recent.length, action: cfg.raid.action },
        });
        if (cfg.raid.action === 'lockdown') {
          await lockdownGuild(guild, { reason: 'Automatic raid protection' });
        }
      }
    }
  }

  // ── New account restrictions ──────────────────────────────────────
  if (cfg.newAccounts?.enabled) {
    const minAge = cfg.newAccounts.minAgeDays || 7;
    if (isNewAccount(member.user.createdTimestamp, minAge, now)) {
      const age = accountAgeDays(member.user.createdTimestamp, now);
      let applied = 'notify';

      if (cfg.newAccounts.action === 'quarantine' && settings.unverifiedRoleId) {
        const role = guild.roles.cache.get(settings.unverifiedRoleId);
        if (role) {
          await member.roles.add(role, 'AutoMod: new account quarantine').catch(() => {});
          applied = 'quarantine';
        }
      } else if (cfg.newAccounts.action === 'timeout') {
        const seconds = Math.min(Math.max(cfg.newAccounts.timeoutSeconds || 300, 30), 28 * 24 * 3600);
        try {
          await member.timeout(seconds * 1000, 'AutoMod: new account restriction');
          applied = 'timeout';
        } catch {
          applied = 'notify';
        }
      }

      await logEvent(guild, 'automod', {
        title: 'AutoMod • New account',
        description: `**${member.user.tag}** joined with an account only **${age.toFixed(1)} days** old (minimum: ${minAge}).\n**Action:** ${applied}`,
        color: BRAND.warning,
        targetId: member.id,
        data: { accountAgeDays: Number(age.toFixed(2)), minAgeDays: minAge, action: applied },
      });
    }
  }
}
