import { useEffect, useMemo, useState } from 'react';
import { NavLink, Outlet, useNavigate, useParams } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  ChevronDown,
  Gift,
  Hash,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Menu,
  MessageSquareWarning,
  ScrollText,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { avatarUrl, guildIconUrl } from '../lib/format.js';

const NAV = [
  { to: 'overview', label: 'Overview', icon: LayoutDashboard },
  { to: 'moderation', label: 'Moderation', icon: ShieldAlert },
  { to: 'automod', label: 'AutoMod', icon: ShieldCheck },
  { to: 'welcome', label: 'Welcome', icon: UserPlus },
  { to: 'verification', label: 'Verification', icon: Sparkles },
  { to: 'roles', label: 'Roles', icon: Users },
  { to: 'channels', label: 'Channels', icon: Hash },
  { to: 'giveaways', label: 'Giveaways', icon: Gift },
  { to: 'tickets', label: 'Tickets', icon: LifeBuoy },
  { to: 'logs', label: 'Logs', icon: ScrollText },
  { to: 'settings', label: 'Bot Settings', icon: Settings },
];

function GuildSwitcher({ guilds, guildId }) {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const current = guilds.find((g) => g.id === guildId);

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [open]);

  return (
    <div className="relative" onClick={(e) => e.stopPropagation()}>
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-2.5 rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2.5 text-left transition hover:border-neon-purple/40 hover:bg-white/[0.06]"
      >
        {current?.icon ? (
          <img src={guildIconUrl(current)} alt="" className="h-8 w-8 rounded-lg object-cover" />
        ) : (
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-neon-gradient text-xs font-bold text-white">
            {(current?.name ?? '?').slice(0, 1).toUpperCase()}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-white">{current?.name ?? 'Select a server'}</p>
          <p className="truncate text-[11px] text-slate-500">
            {current ? `${current.memberCount?.toLocaleString?.() ?? '—'} members` : 'No server selected'}
          </p>
        </div>
        <ChevronDown className={`h-4 w-4 shrink-0 text-slate-400 transition ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="absolute left-0 right-0 top-full z-40 mt-2 max-h-72 overflow-y-auto rounded-xl border border-white/10 bg-ink-850/95 p-1.5 shadow-card backdrop-blur-xl">
          {guilds.length === 0 && <p className="px-3 py-2 text-xs text-slate-500">No manageable servers found.</p>}
          {guilds.map((g) => (
            <button
              key={g.id}
              onClick={() => {
                setOpen(false);
                navigate(`/g/${g.id}/overview`);
              }}
              className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition hover:bg-white/[0.06] ${
                g.id === guildId ? 'bg-neon-purple/15 text-white' : 'text-slate-300'
              }`}
            >
              {g.icon ? (
                <img src={guildIconUrl(g)} alt="" className="h-7 w-7 rounded-md object-cover" />
              ) : (
                <div className="flex h-7 w-7 items-center justify-center rounded-md bg-ink-700 text-[11px] font-bold text-slate-300">
                  {g.name?.slice(0, 1).toUpperCase()}
                </div>
              )}
              <span className="truncate">{g.name}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function Layout() {
  const { user, guilds, logout } = useAuth();
  const { guildId } = useParams();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [botReady, setBotReady] = useState(null);

  useEffect(() => {
    let active = true;
    fetch('/api/health')
      .then((r) => r.json())
      .then((d) => active && setBotReady(Boolean(d.botReady)))
      .catch(() => active && setBotReady(false));
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    setMobileOpen(false);
  }, [guildId]);

  const sidebar = useMemo(
    () => (
      <div className="flex h-full flex-col gap-4 p-4">
        <div className="flex items-center gap-2.5 px-1">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-neon-gradient font-display text-sm font-bold text-white shadow-glow">
            N
          </div>
          <div>
            <p className="font-display text-sm font-bold leading-tight text-white">NEXT&apos;S ERA</p>
            <p className="text-[10px] font-semibold uppercase tracking-widest text-neon-violet/80">Control Panel</p>
          </div>
        </div>

        <GuildSwitcher guilds={guilds} guildId={guildId} />

        <nav className="flex-1 space-y-1 overflow-y-auto pr-1">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={`/g/${guildId}/${item.to}`}
              className={({ isActive }) => `nav-item ${isActive ? 'nav-item-active' : ''}`}
            >
              <item.icon className="h-4.5 w-4.5 h-[18px] w-[18px] shrink-0" />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="space-y-2 border-t border-white/[0.06] pt-3">
          <div className="flex items-center gap-2.5 rounded-xl px-2 py-1.5">
            <img src={avatarUrl(user) || ''} alt="" className="h-8 w-8 rounded-full bg-ink-700 object-cover" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-white">{user?.globalName || user?.username || 'User'}</p>
              <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
                <span className={`h-1.5 w-1.5 rounded-full ${botReady ? 'bg-emerald-400' : 'bg-slate-500'}`} />
                Bot {botReady ? 'online' : 'offline'}
              </p>
            </div>
          </div>
          <button onClick={logout} className="nav-item w-full hover:text-red-300">
            <LogOut className="h-[18px] w-[18px]" />
            <span>Sign out</span>
          </button>
        </div>
      </div>
    ),
    [guilds, guildId, user, botReady, logout],
  );

  return (
    <div className="flex min-h-screen">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 border-r border-white/[0.06] bg-ink-900/60 backdrop-blur-xl lg:block">
        {sidebar}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-ink-950/80 backdrop-blur-sm" onClick={() => setMobileOpen(false)} />
          <aside className="relative z-10 h-full w-72 border-r border-white/10 bg-ink-900">
            <button
              className="absolute right-3 top-3 rounded-lg p-1.5 text-slate-400 hover:bg-white/5 hover:text-white"
              onClick={() => setMobileOpen(false)}
            >
              <X className="h-5 w-5" />
            </button>
            {sidebar}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-white/[0.06] bg-ink-950/70 px-4 py-3 backdrop-blur-xl lg:hidden">
          <button className="rounded-lg p-2 text-slate-300 hover:bg-white/5" onClick={() => setMobileOpen(true)}>
            <Menu className="h-5 w-5" />
          </button>
          <span className="font-display text-sm font-bold text-white">NEXT&apos;S ERA</span>
          <img src={avatarUrl(user) || ''} alt="" className="h-7 w-7 rounded-full bg-ink-700 object-cover" />
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <Outlet />
        </main>

        <footer className="border-t border-white/[0.05] px-6 py-4 text-center text-xs text-slate-600">
          NEXT&apos;S ERA — Discord Management Suite · <Activity className="inline h-3 w-3" /> All systems operational
        </footer>
      </div>
    </div>
  );
}
