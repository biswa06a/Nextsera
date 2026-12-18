import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { Hash, Lock, RefreshCw, ShieldAlert, Unlock } from 'lucide-react';
import { channelsApi } from '../lib/api.js';
import { useAsync, useToast } from '../hooks/useAsync.js';
import { Badge, EmptyState, ErrorState, PageHeader, PageLoader, Toast } from '../components/ui.jsx';
import { channelTypeLabel, formatDate } from '../lib/format.js';

export default function Channels() {
  const { guildId } = useParams();
  const { toast, show, clear } = useToast();
  const [busy, setBusy] = useState(false);
  const { data, loading, error, reload } = useAsync(() => channelsApi.list(guildId), [guildId]);

  async function lockdown() {
    if (!window.confirm('Lock every text channel for @everyone? This is an emergency action.')) return;
    setBusy(true);
    try {
      const res = await channelsApi.lockdown(guildId);
      show(`Lockdown active — ${res.lockedChannels} channel(s) locked`);
      reload();
    } catch (err) {
      show(err.message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function unlockdown() {
    if (!window.confirm('Lift the lockdown and restore previous channel permissions?')) return;
    setBusy(true);
    try {
      const res = await channelsApi.unlockdown(guildId);
      show(`Lockdown lifted — ${res.unlockedChannels} channel(s) restored`);
      reload();
    } catch (err) {
      show(err.message, 'error');
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <PageLoader label="Loading channels…" />;
  if (error) return <ErrorState message={error.message} onRetry={reload} />;

  const { channels, lockdown: isLocked, lockdownStartedAt } = data;

  return (
    <div className="animate-fade-up">
      <PageHeader
        icon={Hash}
        title="Channels"
        description="View every channel the bot can see and manage emergency server lockdown."
        actions={
          <button onClick={reload} className="btn-ghost btn-sm">
            <RefreshCw className="h-4 w-4" /> Refresh
          </button>
        }
      />

      <div className={`card card-pad mb-5 ${isLocked ? 'border-red-500/30' : ''}`}>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                isLocked ? 'bg-red-500/15 text-red-300' : 'bg-white/[0.04] text-slate-400'
              }`}
            >
              {isLocked ? <Lock className="h-5 w-5" /> : <Unlock className="h-5 w-5" />}
            </div>
            <div>
              <h2 className="font-display text-base font-semibold text-white">
                {isLocked ? 'Server lockdown active' : 'Server is unlocked'}
              </h2>
              <p className="mt-0.5 text-xs text-slate-400">
                {isLocked
                  ? `Locked since ${formatDate(lockdownStartedAt)}. @everyone cannot send messages in locked channels.`
                  : 'Lockdown removes @everyone send permissions from all text channels and can be reverted.'}
              </p>
            </div>
          </div>
          {isLocked ? (
            <button className="btn-primary" onClick={unlockdown} disabled={busy}>
              <Unlock className="h-4 w-4" /> {busy ? 'Working…' : 'Lift lockdown'}
            </button>
          ) : (
            <button className="btn-danger" onClick={lockdown} disabled={busy}>
              <ShieldAlert className="h-4 w-4" /> {busy ? 'Working…' : 'Emergency lockdown'}
            </button>
          )}
        </div>
      </div>

      {channels.length === 0 ? (
        <div className="card">
          <EmptyState icon={Hash} title="No channels found" description="The bot may be offline or missing channel access." />
        </div>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Channel</th>
                <th>Type</th>
                <th>Position</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {channels.map((c) => (
                <tr key={c.id}>
                  <td>
                    <span className="flex items-center gap-2 text-slate-200">
                      <Hash className="h-3.5 w-3.5 text-slate-500" />
                      {c.name}
                    </span>
                  </td>
                  <td className="text-slate-400">{channelTypeLabel(c.type)}</td>
                  <td className="text-xs text-slate-500">{c.position}</td>
                  <td>
                    {c.locked ? <Badge tone="red">Locked</Badge> : <Badge tone="green">Open</Badge>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Toast toast={toast} onClose={clear} />
    </div>
  );
}
