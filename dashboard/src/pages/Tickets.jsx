import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { LifeBuoy, MessageSquare, RefreshCw, RotateCcw, Trash2, X } from 'lucide-react';
import { ticketsApi } from '../lib/api.js';
import { useAsync, useToast } from '../hooks/useAsync.js';
import { Badge, EmptyState, ErrorState, Modal, PageHeader, PageLoader, Toast } from '../components/ui.jsx';
import { formatDate, timeAgo } from '../lib/format.js';

const STATUS_TONE = { open: 'green', claimed: 'blue', closed: 'slate' };

export default function Tickets() {
  const { guildId } = useParams();
  const { toast, show, clear } = useToast();
  const [status, setStatus] = useState('');
  const [selected, setSelected] = useState(null);
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const { data, loading, error, reload } = useAsync(() => ticketsApi.list(guildId, status), [guildId, status]);

  async function openTicket(t) {
    setSelected(t);
    setDetail(null);
    setDetailLoading(true);
    try {
      const res = await ticketsApi.get(guildId, t.id);
      setDetail(res.ticket);
    } catch (err) {
      show(err.message, 'error');
    } finally {
      setDetailLoading(false);
    }
  }

  async function close(t) {
    if (!window.confirm(`Close ticket #${t.ticketNumber}?`)) return;
    try {
      await ticketsApi.close(guildId, t.id, 'Closed from dashboard');
      show('Ticket closed');
      setSelected(null);
      reload();
    } catch (err) {
      show(err.message, 'error');
    }
  }

  async function reopen(t) {
    try {
      await ticketsApi.reopen(guildId, t.id);
      show('Ticket reopened');
      setSelected(null);
      reload();
    } catch (err) {
      show(err.message, 'error');
    }
  }

  async function remove(t) {
    if (!window.confirm(`Delete ticket #${t.ticketNumber} and its channel? This cannot be undone.`)) return;
    try {
      await ticketsApi.remove(guildId, t.id);
      show('Ticket deleted');
      setSelected(null);
      reload();
    } catch (err) {
      show(err.message, 'error');
    }
  }

  if (loading) return <PageLoader label="Loading tickets…" />;
  if (error) return <ErrorState message={error.message} onRetry={reload} />;

  const tickets = data?.tickets ?? [];
  const config = data?.config;

  return (
    <div className="animate-fade-up">
      <PageHeader
        icon={LifeBuoy}
        title="Tickets"
        description="Private support channels with claims, transcripts and audit logs. Configure the panel with /ticket setup in Discord."
        actions={
          <button onClick={reload} className="btn-ghost btn-sm">
            <RefreshCw className="h-4 w-4" /> Refresh
          </button>
        }
      />

      {config && (
        <div className="card card-pad mb-5">
          <h2 className="font-display text-sm font-semibold text-white">Ticket panel configuration</h2>
          <div className="mt-3 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <p className="text-[11px] uppercase tracking-wider text-slate-500">Panel channel</p>
              <p className="mt-0.5 font-mono text-xs text-slate-300">{config.panelChannelId || 'Not set'}</p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wider text-slate-500">Log channel</p>
              <p className="mt-0.5 font-mono text-xs text-slate-300">{config.logChannelId || 'Not set'}</p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wider text-slate-500">Staff roles</p>
              <p className="mt-0.5 text-xs text-slate-300">{config.staffRoleIds?.length ? `${config.staffRoleIds.length} role(s)` : 'None'}</p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wider text-slate-500">Categories</p>
              <p className="mt-0.5 text-xs text-slate-300">{config.categories?.length ? `${config.categories.length} category(ies)` : 'Default only'}</p>
            </div>
          </div>
        </div>
      )}

      <div className="mb-4 flex gap-2">
        {[
          ['', 'All'],
          ['open', 'Open'],
          ['claimed', 'Claimed'],
          ['closed', 'Closed'],
        ].map(([val, label]) => (
          <button
            key={label}
            onClick={() => setStatus(val)}
            className={`btn-sm rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              status === val ? 'bg-neon-purple/20 text-neon-violet ring-1 ring-neon-purple/40' : 'bg-white/[0.04] text-slate-400 hover:text-slate-200'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tickets.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={LifeBuoy}
            title="No tickets found"
            description="Set up a panel with /ticket setup and /ticket panel, then members can open tickets."
          />
        </div>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Ticket</th>
                <th>User</th>
                <th>Category</th>
                <th>Status</th>
                <th>Opened</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {tickets.map((t) => (
                <tr key={t.id} className="cursor-pointer" onClick={() => openTicket(t)}>
                  <td className="font-mono text-xs text-slate-300">#{t.ticketNumber}</td>
                  <td className="text-slate-200">{t.username || t.userId}</td>
                  <td className="text-slate-400">{t.categoryLabel || 'General'}</td>
                  <td>
                    <Badge tone={STATUS_TONE[t.status] ?? 'slate'}>{t.status}</Badge>
                  </td>
                  <td className="whitespace-nowrap text-xs text-slate-500">{timeAgo(t.createdAt)}</td>
                  <td className="text-right">
                    <button
                      className="btn-ghost btn-sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        openTicket(t);
                      }}
                    >
                      <MessageSquare className="h-3.5 w-3.5" /> View
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? `Ticket #${selected.ticketNumber}` : ''}
        wide
        footer={
          selected && (
            <>
              {selected.status !== 'closed' && (
                <button className="btn-ghost" onClick={() => close(selected)}>
                  <X className="h-4 w-4" /> Close ticket
                </button>
              )}
              {selected.status === 'closed' && (
                <button className="btn-ghost" onClick={() => reopen(selected)}>
                  <RotateCcw className="h-4 w-4" /> Reopen
                </button>
              )}
              <button className="btn-danger" onClick={() => remove(selected)}>
                <Trash2 className="h-4 w-4" /> Delete
              </button>
            </>
          )
        }
      >
        {detailLoading && <p className="py-6 text-center text-sm text-slate-400">Loading ticket…</p>}
        {detail && (
          <div className="space-y-4">
            <dl className="grid gap-2 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-[11px] uppercase tracking-wider text-slate-500">Opened by</dt>
                <dd className="text-slate-200">{detail.username || detail.userId}</dd>
              </div>
              <div>
                <dt className="text-[11px] uppercase tracking-wider text-slate-500">Category</dt>
                <dd className="text-slate-200">{detail.categoryLabel || 'General'}</dd>
              </div>
              <div>
                <dt className="text-[11px] uppercase tracking-wider text-slate-500">Created</dt>
                <dd className="text-slate-200">{formatDate(detail.createdAt)}</dd>
              </div>
              <div>
                <dt className="text-[11px] uppercase tracking-wider text-slate-500">Status</dt>
                <dd>
                  <Badge tone={STATUS_TONE[detail.status] ?? 'slate'}>{detail.status}</Badge>
                </dd>
              </div>
              {detail.claimedBy && (
                <div>
                  <dt className="text-[11px] uppercase tracking-wider text-slate-500">Claimed by</dt>
                  <dd className="font-mono text-xs text-slate-300">{detail.claimedBy}</dd>
                </div>
              )}
              {detail.closedAt && (
                <div>
                  <dt className="text-[11px] uppercase tracking-wider text-slate-500">Closed</dt>
                  <dd className="text-slate-200">{formatDate(detail.closedAt)}</dd>
                </div>
              )}
            </dl>

            <div>
              <p className="label">Transcript</p>
              {detail.transcript ? (
                <pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded-xl border border-white/[0.06] bg-ink-950/60 p-4 font-mono text-xs leading-relaxed text-slate-300">
                  {detail.transcript}
                </pre>
              ) : (
                <p className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-4 text-xs text-slate-500">
                  No transcript has been generated yet. It is created automatically when the ticket is closed.
                </p>
              )}
            </div>
          </div>
        )}
      </Modal>

      <Toast toast={toast} onClose={clear} />
    </div>
  );
}
