import { useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Search, ShieldAlert, Trash2, TriangleAlert, X } from 'lucide-react';
import { moderationApi } from '../lib/api.js';
import { useAsync, useToast } from '../hooks/useAsync.js';
import { Badge, EmptyState, ErrorState, Modal, PageHeader, PageLoader, StatCard, Toast } from '../components/ui.jsx';
import { caseTypeTone, formatDate, formatDuration, formatNumber, humanizeType, timeAgo } from '../lib/format.js';

const TYPES = ['all', 'ban', 'unban', 'kick', 'timeout', 'untimeout', 'warn', 'clearwarnings', 'purge', 'slowmode', 'lock', 'unlock', 'lockdown', 'automod'];

export default function Moderation() {
  const { guildId } = useParams();
  const [tab, setTab] = useState('cases');
  const [page, setPage] = useState(1);
  const [type, setType] = useState('all');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(null);
  const { toast, show, clear } = useToast();

  const stats = useAsync(() => moderationApi.stats(guildId), [guildId]);
  const cases = useAsync(
    () => moderationApi.cases(guildId, { page, limit: 20, type, search: query }),
    [guildId, page, type, query],
  );
  const warnings = useAsync(() => moderationApi.warnings(guildId), [guildId]);

  function applySearch(e) {
    e.preventDefault();
    setPage(1);
    setQuery(search.trim());
  }

  async function clearWarning(id) {
    try {
      await moderationApi.clearWarning(guildId, id);
      show('Warning cleared');
      warnings.reload();
      stats.reload();
    } catch (err) {
      show(err.message, 'error');
    }
  }

  const typeCounts = stats.data?.byType ?? {};
  const topTypes = useMemo(
    () =>
      Object.entries(typeCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 6),
    [typeCounts],
  );

  if (stats.loading && cases.loading) return <PageLoader label="Loading moderation data…" />;
  if (stats.error && cases.error) return <ErrorState message={stats.error.message} onRetry={stats.reload} />;

  const s = stats.data ?? {};

  return (
    <div className="animate-fade-up">
      <PageHeader
        icon={ShieldAlert}
        title="Moderation"
        description="Every moderation action is recorded with a case ID, reason and expiry. Warnings feed into your escalation thresholds."
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total cases" value={formatNumber(s.totalCases ?? 0)} icon={ShieldAlert} tone="purple" />
        <StatCard label="Active warnings" value={formatNumber(s.activeWarnings ?? 0)} icon={TriangleAlert} tone="amber" />
        <StatCard label="Cases (7 days)" value={formatNumber(s.casesLast7Days ?? 0)} icon={ShieldAlert} tone="blue" />
        <StatCard label="Action types used" value={formatNumber(Object.keys(typeCounts).length)} icon={ShieldAlert} tone="green" />
      </div>

      {topTypes.length > 0 && (
        <div className="card card-pad mt-4">
          <h2 className="mb-3 font-display text-sm font-semibold text-white">Actions by type</h2>
          <div className="flex flex-wrap gap-2">
            {topTypes.map(([t, count]) => (
              <Badge key={t} tone={caseTypeTone(t)}>
                {humanizeType(t)} · {count}
              </Badge>
            ))}
          </div>
        </div>
      )}

      <div className="mt-6 flex gap-2 border-b border-white/[0.06]">
        {['cases', 'warnings'].map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`-mb-px border-b-2 px-4 py-2.5 text-sm font-semibold capitalize transition ${
              tab === t
                ? 'border-neon-purple text-white'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            {t}
            {t === 'warnings' && warnings.data?.warnings?.length ? (
              <span className="ml-1.5 rounded-full bg-neon-purple/20 px-1.5 py-0.5 text-[10px] text-neon-violet">
                {warnings.data.warnings.length}
              </span>
            ) : null}
          </button>
        ))}
      </div>

      {tab === 'cases' && (
        <div className="mt-5">
          <form onSubmit={applySearch} className="mb-4 flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                className="input pl-10"
                placeholder="Search by user, moderator, reason or case number…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <select
              className="input sm:w-48"
              value={type}
              onChange={(e) => {
                setType(e.target.value);
                setPage(1);
              }}
            >
              {TYPES.map((t) => (
                <option key={t} value={t}>
                  {t === 'all' ? 'All types' : humanizeType(t)}
                </option>
              ))}
            </select>
            <button className="btn-primary" type="submit">
              Search
            </button>
          </form>

          {cases.loading ? (
            <PageLoader label="Loading cases…" />
          ) : cases.error ? (
            <ErrorState message={cases.error.message} onRetry={cases.reload} />
          ) : cases.data.cases.length === 0 ? (
            <div className="card">
              <EmptyState
                title="No cases found"
                description="Try adjusting your filters, or use moderation commands in Discord to create a case."
                icon={ShieldAlert}
              />
            </div>
          ) : (
            <>
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Case</th>
                      <th>Type</th>
                      <th>Target</th>
                      <th>Moderator</th>
                      <th>Reason</th>
                      <th>Duration</th>
                      <th>Created</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cases.data.cases.map((c) => (
                      <tr key={c.id} className="cursor-pointer" onClick={() => setSelected(c)}>
                        <td className="font-mono text-xs text-slate-400">#{c.caseNumber}</td>
                        <td>
                          <Badge tone={caseTypeTone(c.type)}>{humanizeType(c.type)}</Badge>
                        </td>
                        <td className="text-slate-300">{c.targetTag || c.targetId}</td>
                        <td className="text-slate-400">{c.moderatorTag || '—'}</td>
                        <td className="max-w-[220px] truncate text-slate-400">{c.reason || '—'}</td>
                        <td className="whitespace-nowrap text-xs text-slate-400">
                          {c.durationSeconds ? formatDuration(c.durationSeconds) : '—'}
                        </td>
                        <td className="whitespace-nowrap text-xs text-slate-500" title={formatDate(c.createdAt)}>
                          {timeAgo(c.createdAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="mt-4 flex items-center justify-between text-sm text-slate-400">
                <span>
                  Page {cases.data.page} of {cases.data.pages} · {formatNumber(cases.data.total)} cases
                </span>
                <div className="flex gap-2">
                  <button
                    className="btn-ghost btn-sm"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    <ChevronLeft className="h-4 w-4" /> Prev
                  </button>
                  <button
                    className="btn-ghost btn-sm"
                    disabled={page >= cases.data.pages}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Next <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {tab === 'warnings' && (
        <div className="mt-5">
          {warnings.loading ? (
            <PageLoader label="Loading warnings…" />
          ) : warnings.error ? (
            <ErrorState message={warnings.error.message} onRetry={warnings.reload} />
          ) : warnings.data.warnings.length === 0 ? (
            <div className="card">
              <EmptyState title="No active warnings" description="Warnings issued with /warn will appear here." icon={TriangleAlert} />
            </div>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>User</th>
                    <th>Reason</th>
                    <th>Moderator</th>
                    <th>Issued</th>
                    <th className="text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {warnings.data.warnings.map((w) => (
                    <tr key={w.id}>
                      <td className="font-mono text-xs text-slate-300">{w.userId}</td>
                      <td className="max-w-[280px] truncate text-slate-300">{w.reason}</td>
                      <td className="text-slate-400">{w.moderatorTag || w.moderatorId}</td>
                      <td className="whitespace-nowrap text-xs text-slate-500">{timeAgo(w.createdAt)}</td>
                      <td className="text-right">
                        <button className="btn-danger btn-sm" onClick={() => clearWarning(w.id)}>
                          <Trash2 className="h-3.5 w-3.5" /> Clear
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? `Case #${selected.caseNumber}` : ''}
        wide
        footer={
          <button className="btn-ghost" onClick={() => setSelected(null)}>
            <X className="h-4 w-4" /> Close
          </button>
        }
      >
        {selected && (
          <dl className="grid gap-3 sm:grid-cols-2">
            {[
              ['Type', humanizeType(selected.type)],
              ['Target', selected.targetTag || selected.targetId],
              ['Target ID', selected.targetId],
              ['Moderator', selected.moderatorTag || selected.moderatorId],
              ['Reason', selected.reason || '—'],
              ['Duration', selected.durationSeconds ? formatDuration(selected.durationSeconds) : '—'],
              ['Created', formatDate(selected.createdAt)],
              ['Expires', selected.expiresAt ? formatDate(selected.expiresAt) : '—'],
              ['Active', selected.active ? 'Yes' : 'No'],
            ].map(([k, v]) => (
              <div key={k} className="rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2">
                <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{k}</dt>
                <dd className="mt-0.5 break-words text-sm text-slate-200">{v}</dd>
              </div>
            ))}
          </dl>
        )}
      </Modal>

      <Toast toast={toast} onClose={clear} />
    </div>
  );
}
