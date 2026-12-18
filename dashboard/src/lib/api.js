/**
 * Tiny fetch wrapper for the dashboard API. All requests are same-origin and
 * rely on the signed httpOnly session cookie.
 */
export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function request(path, { method = 'GET', body, signal } = {}) {
  const res = await fetch(`/api${path}`, {
    method,
    credentials: 'include',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    signal,
  });

  let data = null;
  const text = await res.text();
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!res.ok) {
    const message = data?.error || `Request failed (${res.status})`;
    throw new ApiError(message, res.status);
  }
  return data;
}

export const api = {
  get: (path, opts) => request(path, { ...opts, method: 'GET' }),
  post: (path, body, opts) => request(path, { ...opts, method: 'POST', body }),
  patch: (path, body, opts) => request(path, { ...opts, method: 'PATCH', body }),
  delete: (path, opts) => request(path, { ...opts, method: 'DELETE' }),
};

export const authApi = {
  me: () => api.get('/auth/me'),
  logout: () => api.post('/auth/logout'),
  loginUrl: () => '/api/auth/login',
};

export const guildApi = {
  list: () => api.get('/guilds'),
  overview: (guildId) => api.get(`/guilds/${guildId}/overview`),
  settings: (guildId) => api.get(`/guilds/${guildId}/settings`),
  patchSettings: (guildId, body) => api.patch(`/guilds/${guildId}/settings`, body),
  meta: (guildId) => api.get(`/guilds/${guildId}/meta`),
  bot: (guildId) => api.get(`/guilds/${guildId}/bot`),
};

export const moderationApi = {
  cases: (guildId, params = {}) => {
    const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v != null)).toString();
    return api.get(`/guilds/${guildId}/moderation/cases${qs ? `?${qs}` : ''}`);
  },
  case: (guildId, id) => api.get(`/guilds/${guildId}/moderation/cases/${id}`),
  warnings: (guildId, params = {}) => {
    const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v != null)).toString();
    return api.get(`/guilds/${guildId}/moderation/warnings${qs ? `?${qs}` : ''}`);
  },
  clearWarning: (guildId, id) => api.delete(`/guilds/${guildId}/moderation/warnings/${id}`),
  stats: (guildId) => api.get(`/guilds/${guildId}/moderation/stats`),
};

export const automodApi = {
  get: (guildId) => api.get(`/guilds/${guildId}/automod`),
  patch: (guildId, body) => api.patch(`/guilds/${guildId}/automod`, body),
};

export const welcomeApi = {
  get: (guildId) => api.get(`/guilds/${guildId}/welcome`),
  patch: (guildId, body) => api.patch(`/guilds/${guildId}/welcome`, body),
  getVerification: (guildId) => api.get(`/guilds/${guildId}/verification`),
  patchVerification: (guildId, body) => api.patch(`/guilds/${guildId}/verification`, body),
};

export const rolesApi = {
  list: (guildId) => api.get(`/guilds/${guildId}/roles`),
  patch: (guildId, id, body) => api.patch(`/guilds/${guildId}/roles/${id}`, body),
  remove: (guildId, id) => api.delete(`/guilds/${guildId}/roles/${id}`),
};

export const channelsApi = {
  list: (guildId) => api.get(`/guilds/${guildId}/channels`),
  lockdown: (guildId) => api.post(`/guilds/${guildId}/channels/lockdown`),
  unlockdown: (guildId) => api.post(`/guilds/${guildId}/channels/unlockdown`),
};

export const giveawaysApi = {
  list: (guildId, status) => api.get(`/guilds/${guildId}/giveaways${status ? `?status=${status}` : ''}`),
  create: (guildId, body) => api.post(`/guilds/${guildId}/giveaways`, body),
  end: (guildId, id) => api.post(`/guilds/${guildId}/giveaways/${id}/end`),
  reroll: (guildId, id, count) => api.post(`/guilds/${guildId}/giveaways/${id}/reroll`, { count }),
  cancel: (guildId, id) => api.delete(`/guilds/${guildId}/giveaways/${id}`),
};

export const ticketsApi = {
  list: (guildId, status) => api.get(`/guilds/${guildId}/tickets${status ? `?status=${status}` : ''}`),
  get: (guildId, id) => api.get(`/guilds/${guildId}/tickets/${id}`),
  close: (guildId, id, reason) => api.post(`/guilds/${guildId}/tickets/${id}/close`, { reason }),
  reopen: (guildId, id) => api.post(`/guilds/${guildId}/tickets/${id}/reopen`),
  remove: (guildId, id) => api.delete(`/guilds/${guildId}/tickets/${id}`),
};

export const logsApi = {
  list: (guildId, params = {}) => {
    const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v != null)).toString();
    return api.get(`/guilds/${guildId}/logs${qs ? `?${qs}` : ''}`);
  },
};
