/**
 * Pure AutoMod detection helpers. No Discord.js objects required so these
 * can be unit tested in isolation.
 */

const INVITE_RE = /(?:https?:\/\/)?(?:www\.)?(?:discord\.(?:gg|io|me|li)|discordapp\.com\/invite|discord\.com\/invite)\/([a-z0-9-]+)/i;
const URL_RE = /https?:\/\/([^\s/]+)/gi;
const ZERO_WIDTH_RE = /[\u200B-\u200D\uFEFF]/g;

export function normalizeContent(content) {
  return String(content ?? '')
    .replace(ZERO_WIDTH_RE, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** Normalize for duplicate comparison: strip punctuation and whitespace runs. */
export function fingerprint(content) {
  return normalizeContent(content).replace(/[^\p{L}\p{N}\s]/gu, '').replace(/\s+/g, ' ').trim();
}

export function countMentions({ content = '', mentionCount = 0, roleMentionCount = 0 } = {}) {
  const userMentions = (String(content).match(/<@!?\d{15,25}>/g) || []).length;
  const roleMentions = (String(content).match(/<@&\d{15,25}>/g) || []).length;
  return Math.max(mentionCount, userMentions) + Math.max(roleMentionCount, roleMentions);
}

/** Extract the hostname of every URL in the content (lowercased, no www). */
export function extractDomains(content) {
  const out = [];
  const str = String(content ?? '');
  let match;
  URL_RE.lastIndex = 0;
  while ((match = URL_RE.exec(str)) !== null) {
    out.push(match[1].toLowerCase().replace(/^www\./, ''));
  }
  return out;
}

/**
 * Does the content contain a Discord invite link that is not covered by an
 * allowed domain? Returns the matched invite code or null.
 */
export function findInvite(content, allowedDomains = []) {
  const match = INVITE_RE.exec(String(content ?? ''));
  if (!match) return null;
  const allowed = new Set((allowedDomains || []).map((d) => String(d).toLowerCase().replace(/^www\./, '')));
  const domains = extractDomains(content);
  const host = domains.find((d) => d.includes('discord.gg') || d.includes('discord.com/invite') || d.includes('discordapp.com/invite'));
  if (host && [...allowed].some((a) => host === a || host.endsWith(`.${a}`))) return null;
  return match[1] || 'invite';
}

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Find the first configured bad word present in the content.
 * Matching is case-insensitive and respects word boundaries for latin text.
 */
export function findBadWord(content, words = []) {
  const text = normalizeContent(content);
  if (!text) return null;
  for (const raw of words) {
    const word = normalizeContent(raw);
    if (!word) continue;
    const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegex(word)}(?![\\p{L}\\p{N}])`, 'iu');
    if (pattern.test(text)) return word;
  }
  return null;
}

/**
 * Sliding-window spam check.
 * @param {number[]} timestamps previous message timestamps (ms), mutated in place
 * @param {number} now current timestamp (ms)
 * @param {{maxMessages:number, windowSeconds:number}} config
 * @returns {{spam:boolean, count:number}}
 */
export function checkSpam(timestamps, now, { maxMessages, windowSeconds }) {
  const windowMs = windowSeconds * 1000;
  const cutoff = now - windowMs;
  // drop old entries in place
  while (timestamps.length && timestamps[0] < cutoff) timestamps.shift();
  timestamps.push(now);
  return { spam: timestamps.length >= maxMessages, count: timestamps.length };
}

/**
 * Duplicate message check.
 * @param {Map<string, number[]>} recent map of fingerprint -> timestamps (mutated)
 */
export function checkDuplicate(recent, content, now, { threshold, windowSeconds }) {
  const fp = fingerprint(content);
  if (!fp) return { duplicate: false, count: 0, fingerprint: fp };
  const windowMs = windowSeconds * 1000;
  const cutoff = now - windowMs;
  const list = (recent.get(fp) || []).filter((t) => t >= cutoff);
  list.push(now);
  recent.set(fp, list);
  // prune the map occasionally to avoid unbounded growth
  if (recent.size > 500) {
    for (const [key, times] of recent) {
      const kept = times.filter((t) => t >= cutoff);
      if (kept.length) recent.set(key, kept);
      else recent.delete(key);
    }
  }
  return { duplicate: list.length >= threshold, count: list.length, fingerprint: fp };
}

/** Account age in days (floats allowed). */
export function accountAgeDays(createdAt, now = Date.now()) {
  const created = createdAt instanceof Date ? createdAt.getTime() : Number(createdAt);
  return (now - created) / 86_400_000;
}

export function isNewAccount(createdAt, minAgeDays, now = Date.now()) {
  return accountAgeDays(createdAt, now) < minAgeDays;
}
