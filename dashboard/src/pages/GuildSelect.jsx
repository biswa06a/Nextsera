import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, LogOut, RefreshCw, Search, Server } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { avatarUrl, guildIconUrl } from '../lib/format.js';

export default function GuildSelect() {
  const { user, guilds, logout, refresh } = useAuth();
  const [query, setQuery] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const navigate = useNavigate();

  const filtered = guilds.filter((g) => g.name?.toLowerCase().includes(query.trim().toLowerCase()));

  async function handleRefresh() {
    setRefreshing(true);
    await refresh();
    setRefreshing(false);
  }

  return (
    <div className="mx-auto min-h-screen w-full max-w-5xl px-4 py-10 sm:px-6">
      <header className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-neon-gradient font-display text-base font-bold text-white shadow-glow">
            N
          </div>
          <div>
            <p className="font-display text-lg font-bold leading-tight text-white">NEXT&apos;S ERA</p>
            <p className="text-xs text-slate-500">Choose a server to manage</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-2 rounded-xl border border-white/[0.07] bg-white/[0.03] px-2.5 py-1.5">
            <img src={avatarUrl(user) || ''} alt="" className="h-7 w-7 rounded-full bg-ink-700 object-cover" />
            <span className="text-sm font-medium text-slate-200">{user?.globalName || user?.username}</span>
          </div>
          <button onClick={logout} className="btn-ghost btn-sm" title="Sign out">
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </header>

      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            className="input pl-10"
            placeholder="Search servers…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <button onClick={handleRefresh} className="btn-ghost" disabled={refreshing}>
          <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {guilds.length === 0 ? (
        <div className="card card-pad flex flex-col items-center gap-3 py-16 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white/[0.04] text-slate-500">
            <Server className="h-7 w-7" />
          </div>
          <h2 className="font-display text-lg font-semibold text-white">No manageable servers</h2>
          <p className="max-w-md text-sm text-slate-400">
            The bot isn&apos;t in any server you can manage, or you don&apos;t have the <strong>Manage Server</strong>{' '}
            permission anywhere. Invite the bot and try again.
          </p>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((g, i) => (
            <button
              key={g.id}
              onClick={() => navigate(`/g/${g.id}/overview`)}
              className="card card-hover card-pad group animate-fade-up text-left"
              style={{ animationDelay: `${i * 40}ms` }}
            >
              <div className="flex items-center gap-3">
                {g.icon ? (
                  <img src={guildIconUrl(g)} alt="" className="h-12 w-12 rounded-xl object-cover" />
                ) : (
                  <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-ink-700 font-display text-lg font-bold text-slate-300">
                    {g.name?.slice(0, 1).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-white">{g.name}</p>
                  <p className="text-xs text-slate-500">
                    {g.memberCount?.toLocaleString?.() ?? '—'} members
                    {g.botPresent === false && <span className="ml-1 text-amber-400">· bot offline</span>}
                  </p>
                </div>
                <ArrowRight className="h-4 w-4 shrink-0 text-slate-600 transition group-hover:translate-x-0.5 group-hover:text-neon-violet" />
              </div>
            </button>
          ))}
          {filtered.length === 0 && (
            <p className="col-span-full py-10 text-center text-sm text-slate-500">No servers match “{query}”.</p>
          )}
        </div>
      )}
    </div>
  );
}
