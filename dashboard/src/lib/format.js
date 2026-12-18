/** Shared formatting helpers for the dashboard. */

export function formatNumber(n) {
  if (n == null || Number.isNaN(Number(n))) return '—';
  return new Intl.NumberFormat().format(Number(n));
}

export function formatDate(value, opts = {}) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    ...opts,
  });
}

export function timeAgo(value) {
  if (!value) return '—';
  const d = new Date(value);
  const diff = Date.now() - d.getTime();
  const abs = Math.abs(diff);
  const units = [
    ['year', 31536000000],
    ['month', 2592000000],
    ['day', 86400000],
    ['hour', 3600000],
    ['minute', 60000],
    ['second', 1000],
  ];
  for (const [unit, ms] of units) {
    if (abs >= ms || unit === 'second') {
      const val = Math.round(diff / ms);
      return new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' }).format(-val, unit);
    }
  }
  return '—';
}

export function formatDuration(seconds) {
  if (seconds == null) return '—';
  let s = Math.max(0, Math.floor(Number(seconds)));
  const d = Math.floor(s / 86400);
  s -= d * 86400;
  const h = Math.floor(s / 3600);
  s -= h * 3600;
  const m = Math.floor(s / 60);
  s -= m * 60;
  const parts = [];
  if (d) parts.push(`${d}d`);
  if (h) parts.push(`${h}h`);
  if (m) parts.push(`${m}m`);
  if (s || !parts.length) parts.push(`${s}s`);
  return parts.join(' ');
}

export function formatCountdown(target) {
  if (!target) return '—';
  const diff = new Date(target).getTime() - Date.now();
  if (diff <= 0) return 'ended';
  return formatDuration(Math.floor(diff / 1000));
}

export function initials(name = '?') {
  return String(name)
    .split(/\s+/)
    .map((p) => p[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

export function avatarUrl(user) {
  if (!user) return null;
  const id = user.id ?? user.userId;
  const hash = user.avatar;
  if (!id) return null;
  if (hash) return `https://cdn.discordapp.com/avatars/${id}/${hash}.png?size=128`;
  const idx = Number((BigInt(id) >> 22n) % 6n);
  return `https://cdn.discordapp.com/embed/avatars/${idx}.png`;
}

export function guildIconUrl(guild) {
  if (!guild?.icon) return null;
  return `https://cdn.discordapp.com/icons/${guild.id}/${guild.icon}.png?size=128`;
}

export function humanizeType(type = '') {
  return String(type)
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export const CHANNEL_TYPE_LABELS = {
  0: 'Text',
  2: 'Voice',
  4: 'Category',
  5: 'Announcement',
  13: 'Stage',
  15: 'Forum',
};

export function channelTypeLabel(type) {
  return CHANNEL_TYPE_LABELS[type] ?? `Type ${type}`;
}

export function caseTypeTone(type) {
  switch (type) {
    case 'ban':
    case 'unban':
      return 'red';
    case 'kick':
      return 'amber';
    case 'timeout':
    case 'untimeout':
      return 'purple';
    case 'warn':
      return 'amber';
    case 'automod':
      return 'blue';
    case 'lockdown':
      return 'red';
    default:
      return 'slate';
  }
}
