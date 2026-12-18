import { useParams } from 'react-router-dom';
import {
  Activity,
  Clock,
  Gift,
  Hash,
  LifeBuoy,
  LayoutDashboard,
  RefreshCw,
  ShieldAlert,
  TriangleAlert,
  Users,
} from 'lucide-react';
import { guildApi } from '../lib/api.js';
import { useAsync } from '../hooks/useAsync.js';
import { Badge, EmptyState, ErrorState, PageHeader, PageLoader, StatCard } from '../components/ui.jsx';
import { caseTypeTone, formatDate, formatNumber, humanizeType, timeAgo } from '../lib/format.js';

const MODULE_LABELS = {
  moderation: 'Moderation',
  automod: 'AutoMod',
  welcome: 'Welcome',
  verification: 'Verification',
  roles: 'Roles',
  channels: 'Channels',
  giveaways: 'Giveaways',
  tickets: 'Tickets',
  logging: 'Logging',
  utility: 'Utility',
};

export default function Overview() {
  const { guildId } = useParams();
  const { data, loading, error, reload } = useAsync(() => guildApi.overview(guildId), [guildId]);

  if (loading) return <PageLoader label="Loading server overview…" />;
  if (error) return <ErrorState message={error.message} onRetry={reload} />;

  const { guild, bot, stats, modules, recentCases, recentLogs } = data;

  return (
    <div className="animate-fade-up">
      <PageHeader
        icon={LayoutDashboard}
        title={guild.name}
        description={`${formatNumber(guild.memberCount)} members · Bot ${bot.online ? 'connected' : 'offline'}`}
        actions={
          <button onClick={reload} className="btn-ghost btn-sm">
            <RefreshCw className="h-4 w-4" /> Refresh
          </button>
        }
      />

      {stats.lockdown && (
        <div className="mb-6 flex items-center gap-3 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          <TriangleAlert className="h-5 w-5 shrink-0" />
          <span>
            <strong>Server lockdown is active.</strong> Most channels are locked for @everyone. Lift it from the Channels
            page when the incident is over.
          </span>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Moderation cases" value={formatNumber(stats.moderationCases)} icon={ShieldAlert} tone="purple" />
        <StatCard label="Active warnings" value={formatNumber(stats.activeWarnings)} icon={TriangleAlert} tone="amber" />
        <StatCard
          label="Active giveaways"
          value={formatNumber(stats.activeGiveaways)}
          hint={`${formatNumber(stats.totalGiveaways)} total`}
          icon={Gift}
          tone="blue"
        />
        <StatCard
          label="Open tickets"
          value={formatNumber(stats.openTickets)}
          hint={`${formatNumber(stats.totalTickets)} total`}
          icon={LifeBuoy}
          tone="green"
        />
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <div className="card card-pad lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-white">Recent moderation</h2>
            <Badge tone="purple">{recentCases.length} latest</Badge>
          </div>
          {recentCases.length === 0 ? (
            <EmptyState
              title="No moderation cases yet"
              description="Actions taken with /ban, /kick, /timeout, /warn and AutoMod will show up here."
              icon={ShieldAlert}
            />
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Case</th>
                    <th>Type</th>
                    <th>Target</th>
                    <th>Moderator</th>
                    <th>When</th>
                  </tr>
                </thead>
                <tbody>
                  {recentCases.map((c) => (
                    <tr key={c.id}>
                      <td className="font-mono text-xs text-slate-400">#{c.caseNumber}</td>
                      <td>
                        <Badge tone={caseTypeTone(c.type)}>{humanizeType(c.type)}</Badge>
                      </td>
                      <td className="text-slate-300">{c.targetTag || c.targetId}</td>
                      <td className="text-slate-400">{c.moderatorTag || '—'}</td>
                      <td className="whitespace-nowrap text-xs text-slate-500">{timeAgo(c.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="space-y-4">
          <div className="card card-pad">
            <h2 className="mb-3 font-display text-base font-semibold text-white">Bot status</h2>
            <dl className="space-y-2.5 text-sm">
              <div className="flex items-center justify-between">
                <dt className="flex items-center gap-2 text-slate-400">
                  <Activity className="h-4 w-4" /> Connection
                </dt>
                <dd>
                  {bot.online ? <Badge tone="green">Online</Badge> : <Badge tone="red">Offline</Badge>}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="flex items-center gap-2 text-slate-400">
                  <Clock className="h-4 w-4" /> Uptime
                </dt>
                <dd className="font-medium text-slate-200">{bot.uptime}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-slate-400">Gateway ping</dt>
                <dd className="font-medium text-slate-200">{bot.ping != null ? `${bot.ping} ms` : '—'}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-slate-400">Servers</dt>
                <dd className="font-medium text-slate-200">{formatNumber(bot.guildCount)}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="flex items-center gap-2 text-slate-400">
                  <Users className="h-4 w-4" /> Role menus
                </dt>
                <dd className="font-medium text-slate-200">{formatNumber(stats.roleMenus)}</dd>
              </div>
            </dl>
          </div>

          <div className="card card-pad">
            <h2 className="mb-3 font-display text-base font-semibold text-white">Modules</h2>
            <div className="grid grid-cols-2 gap-2">
              {Object.entries(MODULE_LABELS).map(([key, label]) => {
                const on = modules?.[key] !== false;
                return (
                  <div
                    key={key}
                    className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-xs font-medium ${
                      on
                        ? 'border-neon-purple/25 bg-neon-purple/10 text-slate-200'
                        : 'border-white/[0.06] bg-white/[0.02] text-slate-500'
                    }`}
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${on ? 'bg-emerald-400' : 'bg-slate-600'}`} />
                    {label}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      <div className="card card-pad mt-4">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-base font-semibold text-white">Recent activity</h2>
          <Badge tone="blue">{recentLogs.length} events</Badge>
        </div>
        {recentLogs.length === 0 ? (
          <EmptyState title="No logged events yet" description="Server activity will appear here as it happens." icon={Hash} />
        ) : (
          <ul className="divide-y divide-white/[0.05]">
            {recentLogs.map((ev) => (
              <li key={ev.id} className="flex items-start gap-3 py-2.5">
                <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-neon-violet" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-slate-200">{ev.summary || humanizeType(ev.type)}</p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    <span className="uppercase tracking-wide text-slate-400">{humanizeType(ev.type)}</span> ·{' '}
                    {formatDate(ev.createdAt)}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
