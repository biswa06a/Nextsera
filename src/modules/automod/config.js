/**
 * AutoMod configuration shape + defaults.
 * Stored in GuildSettings.automod (JSON) and editable from the dashboard.
 *
 * Actions: "delete" (delete message only), "warn", "timeout"
 * Escalation: after N offenses within `windowMinutes`, apply `timeoutSeconds`.
 * Nothing here ever bans automatically — destructive permanent actions are
 * intentionally left to human moderators.
 */
export const DEFAULT_AUTOMOD = {
  enabled: false,

  antiSpam: {
    enabled: true,
    maxMessages: 5,
    windowSeconds: 5,
    action: 'delete',
  },

  duplicateMessages: {
    enabled: true,
    threshold: 3,
    windowSeconds: 15,
    action: 'delete',
  },

  mentions: {
    enabled: true,
    maxMentions: 5,
    action: 'delete',
  },

  invites: {
    enabled: true,
    action: 'delete',
  },

  badWords: {
    enabled: false,
    words: [],
    action: 'delete',
  },

  raid: {
    enabled: true,
    joinsPerMinute: 10,
    action: 'notify', // notify | lockdown
  },

  newAccounts: {
    enabled: false,
    minAgeDays: 7,
    action: 'notify', // notify | quarantine (assign unverified role) | timeout
    timeoutSeconds: 300,
  },

  /// Offense escalation shared by all rules
  escalation: {
    warnAfter: 2,
    timeoutAfter: 4,
    timeoutSeconds: 600,
    windowMinutes: 30,
  },

  /// Exemptions
  exemptRoleIds: [],
  exemptChannelIds: [],
  /// Domains exempt from invite filtering (e.g. add "discord.gg" to allow invites)
  allowedDomains: [],

  /// Log channel for automod events (falls back to logChannels.automod / default)
  logChannelId: null,
};

function mergeSection(defaults, incoming) {
  if (!incoming || typeof incoming !== 'object') return { ...defaults };
  const out = { ...defaults };
  for (const key of Object.keys(defaults)) {
    const value = incoming[key];
    if (value === undefined || value === null) continue;
    if (Array.isArray(defaults[key])) {
      out[key] = Array.isArray(value) ? value : defaults[key];
    } else if (typeof defaults[key] === 'object') {
      out[key] = mergeSection(defaults[key], value);
    } else if (typeof defaults[key] === typeof value) {
      out[key] = value;
    }
  }
  return out;
}

/** Merge stored JSON over defaults so new fields always exist. */
export function normalizeAutomod(stored) {
  const merged = mergeSection(DEFAULT_AUTOMOD, stored || {});
  merged.badWords.words = [...new Set(merged.badWords.words.map((w) => String(w).trim().toLowerCase()).filter(Boolean))];
  merged.allowedDomains = [...new Set(merged.allowedDomains.map((d) => String(d).trim().toLowerCase()).filter(Boolean))];
  merged.exemptRoleIds = [...new Set(merged.exemptRoleIds.map(String).filter(Boolean))];
  merged.exemptChannelIds = [...new Set(merged.exemptChannelIds.map(String).filter(Boolean))];
  return merged;
}

/** Validate + coerce an automod config patch coming from the API. */
export function validateAutomodPatch(patch) {
  const errors = [];
  const out = {};

  const clampInt = (value, min, max, path) => {
    const n = Number(value);
    if (!Number.isFinite(n) || n < min || n > max) {
      errors.push(`${path} must be a number between ${min} and ${max}`);
      return undefined;
    }
    return Math.floor(n);
  };

  if (patch.enabled !== undefined) out.enabled = Boolean(patch.enabled);

  const actions = ['delete', 'warn', 'timeout'];
  const section = (name, fn) => {
    if (patch[name] === undefined) return;
    if (typeof patch[name] !== 'object' || patch[name] === null) {
      errors.push(`${name} must be an object`);
      return;
    }
    out[name] = fn(patch[name]);
  };

  section('antiSpam', (s) => {
    const o = {};
    if (s.enabled !== undefined) o.enabled = Boolean(s.enabled);
    if (s.maxMessages !== undefined) o.maxMessages = clampInt(s.maxMessages, 2, 50, 'antiSpam.maxMessages');
    if (s.windowSeconds !== undefined) o.windowSeconds = clampInt(s.windowSeconds, 1, 120, 'antiSpam.windowSeconds');
    if (s.action !== undefined) {
      if (!actions.includes(s.action)) errors.push('antiSpam.action is invalid');
      else o.action = s.action;
    }
    return o;
  });

  section('duplicateMessages', (s) => {
    const o = {};
    if (s.enabled !== undefined) o.enabled = Boolean(s.enabled);
    if (s.threshold !== undefined) o.threshold = clampInt(s.threshold, 2, 20, 'duplicateMessages.threshold');
    if (s.windowSeconds !== undefined) o.windowSeconds = clampInt(s.windowSeconds, 5, 300, 'duplicateMessages.windowSeconds');
    if (s.action !== undefined) {
      if (!actions.includes(s.action)) errors.push('duplicateMessages.action is invalid');
      else o.action = s.action;
    }
    return o;
  });

  section('mentions', (s) => {
    const o = {};
    if (s.enabled !== undefined) o.enabled = Boolean(s.enabled);
    if (s.maxMentions !== undefined) o.maxMentions = clampInt(s.maxMentions, 1, 50, 'mentions.maxMentions');
    if (s.action !== undefined) {
      if (!actions.includes(s.action)) errors.push('mentions.action is invalid');
      else o.action = s.action;
    }
    return o;
  });

  section('invites', (s) => {
    const o = {};
    if (s.enabled !== undefined) o.enabled = Boolean(s.enabled);
    if (s.action !== undefined) {
      if (!actions.includes(s.action)) errors.push('invites.action is invalid');
      else o.action = s.action;
    }
    return o;
  });

  section('badWords', (s) => {
    const o = {};
    if (s.enabled !== undefined) o.enabled = Boolean(s.enabled);
    if (s.words !== undefined) {
      if (!Array.isArray(s.words)) errors.push('badWords.words must be an array');
      else o.words = s.words.map((w) => String(w).trim().toLowerCase()).filter(Boolean).slice(0, 500);
    }
    if (s.action !== undefined) {
      if (!actions.includes(s.action)) errors.push('badWords.action is invalid');
      else o.action = s.action;
    }
    return o;
  });

  section('raid', (s) => {
    const o = {};
    if (s.enabled !== undefined) o.enabled = Boolean(s.enabled);
    if (s.joinsPerMinute !== undefined) o.joinsPerMinute = clampInt(s.joinsPerMinute, 3, 100, 'raid.joinsPerMinute');
    if (s.action !== undefined) {
      if (!['notify', 'lockdown'].includes(s.action)) errors.push('raid.action is invalid');
      else o.action = s.action;
    }
    return o;
  });

  section('newAccounts', (s) => {
    const o = {};
    if (s.enabled !== undefined) o.enabled = Boolean(s.enabled);
    if (s.minAgeDays !== undefined) o.minAgeDays = clampInt(s.minAgeDays, 1, 365, 'newAccounts.minAgeDays');
    if (s.action !== undefined) {
      if (!['notify', 'quarantine', 'timeout'].includes(s.action)) errors.push('newAccounts.action is invalid');
      else o.action = s.action;
    }
    if (s.timeoutSeconds !== undefined) o.timeoutSeconds = clampInt(s.timeoutSeconds, 30, 2419200, 'newAccounts.timeoutSeconds');
    return o;
  });

  section('escalation', (s) => {
    const o = {};
    if (s.warnAfter !== undefined) o.warnAfter = clampInt(s.warnAfter, 1, 20, 'escalation.warnAfter');
    if (s.timeoutAfter !== undefined) o.timeoutAfter = clampInt(s.timeoutAfter, 2, 50, 'escalation.timeoutAfter');
    if (s.timeoutSeconds !== undefined) o.timeoutSeconds = clampInt(s.timeoutSeconds, 30, 2419200, 'escalation.timeoutSeconds');
    if (s.windowMinutes !== undefined) o.windowMinutes = clampInt(s.windowMinutes, 1, 1440, 'escalation.windowMinutes');
    return o;
  });

  if (patch.exemptRoleIds !== undefined) {
    if (!Array.isArray(patch.exemptRoleIds)) errors.push('exemptRoleIds must be an array');
    else out.exemptRoleIds = patch.exemptRoleIds.map(String).filter(Boolean).slice(0, 100);
  }
  if (patch.exemptChannelIds !== undefined) {
    if (!Array.isArray(patch.exemptChannelIds)) errors.push('exemptChannelIds must be an array');
    else out.exemptChannelIds = patch.exemptChannelIds.map(String).filter(Boolean).slice(0, 100);
  }
  if (patch.allowedDomains !== undefined) {
    if (!Array.isArray(patch.allowedDomains)) errors.push('allowedDomains must be an array');
    else out.allowedDomains = patch.allowedDomains.map((d) => String(d).trim().toLowerCase()).filter(Boolean).slice(0, 200);
  }
  if (patch.logChannelId !== undefined) {
    out.logChannelId = patch.logChannelId ? String(patch.logChannelId) : null;
  }

  return { errors, value: out };
}
