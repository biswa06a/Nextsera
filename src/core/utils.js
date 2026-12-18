import { randomInt } from 'node:crypto';

const UNIT_SECONDS = { s: 1, m: 60, h: 3600, d: 86400, w: 604800 };

/**
 * Parse a human duration like "10m", "1h30m", "2d", "1w" into seconds.
 * Returns null when the input is invalid. Supports a bare number (seconds).
 */
export function parseDuration(input) {
  if (input === null || input === undefined) return null;
  if (typeof input === 'number') return Number.isFinite(input) && input > 0 ? Math.floor(input) : null;

  const str = String(input).trim().toLowerCase();
  if (!str) return null;

  // Remove all whitespace so "5 s" and "1h 30m" parse the same as "5s" / "1h30m".
  const compact = str.replace(/\s+/g, '');

  if (/^\d+$/.test(compact)) {
    const n = Number.parseInt(compact, 10);
    return n > 0 ? n : null;
  }

  const re = /(\d+)(s|m|h|d|w)/g;
  let total = 0;
  let consumed = 0;
  let match;
  while ((match = re.exec(compact)) !== null) {
    total += Number.parseInt(match[1], 10) * UNIT_SECONDS[match[2]];
    consumed += match[0].length;
  }
  // Reject garbage such as "10mfoo"
  if (consumed !== compact.length || total <= 0) return null;
  return total;
}

export function formatDuration(totalSeconds) {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) return '0s';
  let remaining = Math.floor(totalSeconds);
  const parts = [];
  const units = [
    ['d', 86400],
    ['h', 3600],
    ['m', 60],
    ['s', 1],
  ];
  for (const [label, size] of units) {
    if (remaining >= size) {
      const value = Math.floor(remaining / size);
      remaining -= value * size;
      parts.push(`${value}${label}`);
    }
  }
  return parts.join(' ');
}

export function truncate(text, max = 1024) {
  if (!text) return '';
  const str = String(text);
  return str.length > max ? `${str.slice(0, max - 1)}…` : str;
}

/**
 * Render welcome-style placeholders.
 * Supported: {user} {username} {tag} {server} {memberCount} {count}
 */
export function renderPlaceholders(template, ctx = {}) {
  if (!template) return '';
  const values = {
    user: ctx.mention ?? (ctx.userId ? `<@${ctx.userId}>` : ''),
    username: ctx.username ?? '',
    tag: ctx.tag ?? ctx.username ?? '',
    server: ctx.serverName ?? '',
    memberCount: ctx.memberCount !== undefined ? String(ctx.memberCount) : '',
    count: ctx.memberCount !== undefined ? String(ctx.memberCount) : '',
  };
  return String(template).replace(/\{(user|username|tag|server|memberCount|count)\}/g, (_, key) => values[key] ?? '');
}

export function chunk(array, size) {
  const out = [];
  for (let i = 0; i < array.length; i += size) out.push(array.slice(i, i + size));
  return out;
}

/**
 * Cryptographically secure selection of `count` unique items.
 * Uses Fisher–Yates with crypto.randomInt. Returns fewer items if the pool is smaller.
 */
export function securePick(items, count) {
  const pool = [...items];
  const n = Math.max(0, Math.min(count, pool.length));
  for (let i = 0; i < n; i += 1) {
    const j = randomInt(i, pool.length);
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, n);
}

export function escapeMarkdown(text) {
  return String(text ?? '').replace(/([*_`~|\\>])/g, '\\$1');
}

export function normalizeEmoji(emoji) {
  if (!emoji) return null;
  return String(emoji).replace(/[\uFE0F]/g, '').trim();
}

export function isSnowflake(value) {
  return typeof value === 'string' && /^\d{15,25}$/.test(value);
}

export function relativeTimestamp(date) {
  const d = date instanceof Date ? date : new Date(date);
  return `<t:${Math.floor(d.getTime() / 1000)}:R>`;
}

export function absoluteTimestamp(date) {
  const d = date instanceof Date ? date : new Date(date);
  return `<t:${Math.floor(d.getTime() / 1000)}:f>`;
}
