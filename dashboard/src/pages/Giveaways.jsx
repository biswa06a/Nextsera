import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { Gift, Plus, RefreshCw, RotateCcw, Square, Trash2, Trophy } from 'lucide-react';
import { giveawaysApi, guildApi } from '../lib/api.js';
import { useAsync, useToast } from '../hooks/useAsync.js';
import { Badge, EmptyState, ErrorState, Field, Modal, PageHeader, PageLoader, Toast } from '../components/ui.jsx';
import { formatCountdown, formatDate, formatDuration, formatNumber } from '../lib/format.js';

const STATUS_TONE = { active: 'green', ended: 'purple', cancelled: 'slate' };

export default function Giveaways() {
  const { guildId } = useParams();
  const { toast, show, clear } = useToast();
  const [status, setStatus] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ prize: '', description: '', channelId: '', duration: '1h', winnerCount: 1, requiredRoleIds: [], excludedRoleIds: [] });

  const { data, loading, error, reload } = useAsync(() => giveawaysApi.list(guildId, status), [guildId, status]);
  const meta = useAsync(() => guildApi.meta(guildId), [guildId]);

  const channels = meta.data?.channels ?? [];
  const roles = meta.data?.roles ?? [];

  async function create() {
    if (!form.prize.trim()) return show('Prize is required', 'error');
    if (!form.channelId) return show('Choose a channel', 'error');
    const seconds = parseDurationInput(form.duration);
    if (!seconds || seconds < 30) return show('Duration must be at least 30 seconds (e.g. 1h, 30m, 2d)', 'error');

    setBusy(true);
    try {
      await giveawaysApi.create(guildId, {
        prize: form.prize.trim(),
        description: form.description.trim() || null,
        channelId: form.channelId,
        durationSeconds: seconds,
        winnerCount: Number(form.winnerCount) || 1,
        requiredRoleIds: form.requiredRoleIds,
        excludedRoleIds: form.excludedRoleIds,
      });
      show('Giveaway created');
      setCreateOpen(false);
      setForm({ prize: '', description: '', channelId: '', duration: '1h', winnerCount: 1, requiredRoleIds: [], excludedRoleIds: [] });
      reload();
    } catch (err) {
      show(err.message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function end(g) {
    if (!window.confirm(`End “${g.prize}” now and pick winners?`)) return;
    try {
      const res = await giveawaysApi.end(guildId, g.id);
      show(res.winners?.length ? `Winners: ${res.winners.length}` : 'Giveaway ended');
      reload();
    } catch (err) {
      show(err.message, 'error');
    }
  }

  async function reroll(g) {
    if (!window.confirm(`Reroll winners for “${g.prize}”?`)) return;
    try {
      const res = await giveawaysApi.reroll(guildId, g.id);
      show(`Rerolled — ${res.winners?.length ?? 0} new winner(s)`);
      reload();
    } catch (err) {
      show(err.message, 'error');
    }
  }

  async function cancel(g) {
    if (!window.confirm(`Cancel “${g.prize}”? This cannot be undone.`)) return;
    try {
      await giveawaysApi.cancel(guildId, g.id);
      show('Giveaway cancelled');
      reload();
    } catch (err) {
      show(err.message, 'error');
    }
  }

  if (loading) return <PageLoader label="Loading giveaways…" />;
  if (error) return <ErrorState message={error.message} onRetry={reload} />;

  const giveaways = data?.giveaways ?? [];

  return (
    <div className="animate-fade-up">
      <PageHeader
        icon={Gift}
        title="Giveaways"
        description="Create and manage giveaways with button entries, role requirements, secure random winners and instant rerolls."
        actions={
          <>
            <button onClick={reload} className="btn-ghost btn-sm">
              <RefreshCw className="h-4 w-4" /> Refresh
            </button>
            <button className="btn-primary" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" /> New giveaway
            </button>
          </>
        }
      />

      <div className="mb-4 flex gap-2">
        {[
          ['', 'All'],
          ['active', 'Active'],
          ['ended', 'Ended'],
          ['cancelled', 'Cancelled'],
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

      {giveaways.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={Gift}
            title="No giveaways yet"
            description="Create a giveaway from here or with /giveaway create in Discord."
            action={
              <button className="btn-primary" onClick={() => setCreateOpen(true)}>
                <Plus className="h-4 w-4" /> New giveaway
              </button>
            }
          />
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {giveaways.map((g) => (
            <div key={g.id} className="card card-pad">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="truncate font-display text-base font-semibold text-white">{g.prize}</h3>
                    <Badge tone={STATUS_TONE[g.status] ?? 'slate'}>{g.status}</Badge>
                  </div>
                  {g.description && <p className="mt-1 text-xs text-slate-400">{g.description}</p>}
                  <p className="mt-1.5 text-xs text-slate-500">
                    {g.status === 'active'
                      ? `Ends in ${formatCountdown(g.endsAt)} · ${formatDate(g.endsAt)}`
                      : `Ended ${formatDate(g.endedAt || g.endsAt)}`}
                  </p>
                </div>
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-neon-purple/15 text-neon-violet">
                  <Gift className="h-5 w-5" />
                </div>
              </div>

              <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] py-2">
                  <p className="font-display text-lg font-bold text-white">{formatNumber(g.entryCount)}</p>
                  <p className="text-[10px] uppercase tracking-wider text-slate-500">Entries</p>
                </div>
                <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] py-2">
                  <p className="font-display text-lg font-bold text-white">{g.winnerCount}</p>
                  <p className="text-[10px] uppercase tracking-wider text-slate-500">Winners</p>
                </div>
                <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] py-2">
                  <p className="font-display text-lg font-bold text-white">{g.requiredRoleIds?.length ?? 0}</p>
                  <p className="text-[10px] uppercase tracking-wider text-slate-500">Role gates</p>
                </div>
              </div>

              {g.winners?.length > 0 && (
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <Trophy className="h-3.5 w-3.5 text-amber-400" />
                  {g.winners.map((w) => (
                    <span key={w} className="rounded-md bg-amber-500/10 px-2 py-0.5 font-mono text-[11px] text-amber-300">
                      {w}
                    </span>
                  ))}
                </div>
              )}

              <div className="mt-4 flex flex-wrap justify-end gap-2 border-t border-white/[0.06] pt-3">
                {g.status === 'active' && (
                  <>
                    <button className="btn-ghost btn-sm" onClick={() => end(g)}>
                      <Square className="h-3.5 w-3.5" /> End now
                    </button>
                    <button className="btn-danger btn-sm" onClick={() => cancel(g)}>
                      <Trash2 className="h-3.5 w-3.5" /> Cancel
                    </button>
                  </>
                )}
                {g.status === 'ended' && (
                  <button className="btn-ghost btn-sm" onClick={() => reroll(g)}>
                    <RotateCcw className="h-3.5 w-3.5" /> Reroll
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create giveaway"
        wide
        footer={
          <>
            <button className="btn-ghost" onClick={() => setCreateOpen(false)}>
              Cancel
            </button>
            <button className="btn-primary" onClick={create} disabled={busy}>
              {busy ? 'Creating…' : 'Create giveaway'}
            </button>
          </>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Field label="Prize">
              <input className="input" value={form.prize} onChange={(e) => setForm({ ...form, prize: e.target.value })} placeholder="Nitro Classic" />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field label="Description (optional)">
              <input className="input" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </Field>
          </div>
          <Field label="Channel">
            <select className="input" value={form.channelId} onChange={(e) => setForm({ ...form, channelId: e.target.value })}>
              <option value="">Select a channel…</option>
              {channels.map((c) => (
                <option key={c.id} value={c.id}>
                  #{c.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Duration" hint="e.g. 30m, 2h, 3d">
            <input className="input" value={form.duration} onChange={(e) => setForm({ ...form, duration: e.target.value })} />
          </Field>
          <Field label="Winner count">
            <input
              type="number"
              min={1}
              max={50}
              className="input"
              value={form.winnerCount}
              onChange={(e) => setForm({ ...form, winnerCount: Number(e.target.value) })}
            />
          </Field>
          <Field label="Required roles (optional)">
            <select
              className="input"
              value=""
              onChange={(e) => {
                const id = e.target.value;
                if (id && !form.requiredRoleIds.includes(id)) setForm({ ...form, requiredRoleIds: [...form.requiredRoleIds, id] });
              }}
            >
              <option value="">Add a role requirement…</option>
              {roles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </Field>
          {form.requiredRoleIds.length > 0 && (
            <div className="sm:col-span-2 flex flex-wrap gap-1.5">
              {form.requiredRoleIds.map((id) => {
                const r = roles.find((x) => x.id === id);
                return (
                  <span key={id} className="inline-flex items-center gap-1 rounded-lg bg-neon-purple/15 px-2 py-1 text-xs text-neon-violet">
                    {r?.name ?? id}
                    <button onClick={() => setForm({ ...form, requiredRoleIds: form.requiredRoleIds.filter((x) => x !== id) })}>
                      ×
                    </button>
                  </span>
                );
              })}
            </div>
          )}
        </div>
      </Modal>

      <Toast toast={toast} onClose={clear} />
    </div>
  );
}

function parseDurationInput(input) {
  const m = String(input || '').trim().match(/^(\d+)\s*(s|m|h|d)$/i);
  if (!m) return null;
  const n = Number(m[1]);
  const mult = { s: 1, m: 60, h: 3600, d: 86400 }[m[2].toLowerCase()];
  return n * mult;
}
