import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, RefreshCw, ScrollText } from 'lucide-react';
import { logsApi } from '../lib/api.js';
import { useAsync } from '../hooks/useAsync.js';
import { Badge, EmptyState, ErrorState, PageHeader, PageLoader } from '../components/ui.jsx';
import { formatDate, humanizeType, timeAgo } from '../lib/format.js';

const TYPE_TONE = {
  member_join: 'green',
  member_leave: 'slate',
  message_edit: 'blue',
  message_delete: 'amber',
  ban: 'red',
  unban: 'green',
  kick: 'amber',
  timeout: 'purple',
  role_change: 'purple',
  channel_create: 'blue',
  channel_delete: 'red',
  permission_change: 'amber',
  giveaway: 'green',
  ticket: 'blue',
  verification: 'green',
  moderation: 'purple',
  automod: 'blue',
};

export default function Logs() {
  const { guildId } = useParams();
  const [type, setType] = useState('all');
  const [limit, setLimit] = useState(50);
  const [before, setBefore] = useState(null);

  const { data, loading, error, reload } = useAsync(
    () => logsApi.list(guildId, { type, limit, before }),
    [guildId, type, limit, before],
  );

  const types = data?.types ?? [];

  return (
    <div className="animate-fade-up">
      <PageHeader
        icon={ScrollText}
        title="Logs"
        description="A full audit trail of moderation actions, member activity, role and channel changes, giveaways and tickets."
        actions={
          <button onClick={reload} className="btn-ghost btn-sm">
            <RefreshCw className="h-4 w-4" /> Refresh
          </button>
        }
      />

      <div className="mb-4 flex flex-col gap-2 sm:flex-row">
        <select
          className="input sm:w-56"
          value={type}
          onChange={(e) => {
            setType(e.target.value);
            setBefore(null);
          }}
        >
          <option value="all">All event types</option>
          {types.map((t) => (
            <option key={t} value={t}>
              {humanizeType(t)}
            </option>
          ))}
        </select>
        <select
          className="input sm:w-40"
          value={limit}
          onChange={(e) => {
            setLimit(Number(e.target.value));
            setBefore(null);
          }}
        >
          {[25, 50, 100, 200].map((n) => (
            <option key={n} value={n}>
              {n} per page
            </option>
          ))}
        </select>
        {before && (
          <button className="btn-ghost btn-sm" onClick={() => setBefore(null)}>
            Back to latest
          </button>
        )}
      </div>

      {loading ? (
        <PageLoader label="Loading logs…" />
      ) : error ? (
        <ErrorState message={error.message} onRetry={reload} />
      ) : data.events.length === 0 ? (
        <div className="card">
          <EmptyState icon={ScrollText} title="No log events" description="Activity will appear here as it happens in your server." />
        </div>
      ) : (
        <>
          <div className="space-y-2">
            {data.events.map((ev) => (
              <div key={ev.id} className="card flex items-start gap-3 px-4 py-3">
                <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-neon-violet" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={TYPE_TONE[ev.type] ?? 'slate'}>{humanizeType(ev.type)}</Badge>
                    <span className="text-xs text-slate-500" title={formatDate(ev.createdAt)}>
                      {timeAgo(ev.createdAt)}
                    </span>
                  </div>
                  <p className="mt-1.5 text-sm text-slate-200">{ev.summary || 'No summary recorded.'}</p>
                  {(ev.actorId || ev.targetId) && (
                    <p className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 font-mono text-[11px] text-slate-500">
                      {ev.actorId && <span>actor: {ev.actorId}</span>}
                      {ev.targetId && <span>target: {ev.targetId}</span>}
                      {ev.channelId && <span>channel: {ev.channelId}</span>}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="mt-4 flex items-center justify-between text-sm text-slate-400">
            <span>Showing {data.events.length} event(s)</span>
            <div className="flex gap-2">
              <button
                className="btn-ghost btn-sm"
                disabled={data.events.length < limit}
                onClick={() => {
                  const last = data.events[data.events.length - 1];
                  if (last) setBefore(last.createdAt);
                }}
              >
                <ChevronLeft className="h-4 w-4" /> Older
              </button>
              <button className="btn-ghost btn-sm" disabled={!before} onClick={() => setBefore(null)}>
                Newer <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
