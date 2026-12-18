import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Plus, Save, ShieldCheck, Trash2, X } from 'lucide-react';
import { automodApi, guildApi } from '../lib/api.js';
import { useAsync, useToast } from '../hooks/useAsync.js';
import { ErrorState, Field, PageHeader, PageLoader, Toggle, Toast } from '../components/ui.jsx';

const ACTIONS = [
  { value: 'delete', label: 'Delete message' },
  { value: 'warn', label: 'Warn member' },
  { value: 'timeout', label: 'Timeout member' },
];

function RuleCard({ title, description, enabled, onToggle, children }) {
  return (
    <div className={`card card-pad transition ${enabled ? 'border-neon-purple/25' : ''}`}>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="font-display text-sm font-semibold text-white">{title}</h3>
          <p className="mt-1 text-xs text-slate-400">{description}</p>
        </div>
        <Toggle checked={enabled} onChange={onToggle} />
      </div>
      {enabled && <div className="mt-4 grid gap-3 border-t border-white/[0.06] pt-4 sm:grid-cols-2">{children}</div>}
    </div>
  );
}

function ActionSelect({ value, onChange, options = ACTIONS }) {
  return (
    <select className="input" value={value} onChange={(e) => onChange(e.target.value)}>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

function NumberInput({ value, onChange, min, max, step = 1 }) {
  return (
    <input
      type="number"
      className="input"
      value={value}
      min={min}
      max={max}
      step={step}
      onChange={(e) => onChange(Number(e.target.value))}
    />
  );
}

export default function AutoMod() {
  const { guildId } = useParams();
  const { toast, show, clear } = useToast();
  const [cfg, setCfg] = useState(null);
  const [saving, setSaving] = useState(false);
  const [wordInput, setWordInput] = useState('');
  const [domainInput, setDomainInput] = useState('');

  const { data, loading, error, reload } = useAsync(() => automodApi.get(guildId), [guildId]);
  const meta = useAsync(() => guildApi.meta(guildId), [guildId]);

  useEffect(() => {
    if (data?.automod) setCfg(data.automod);
  }, [data]);

  if (loading || !cfg) return <PageLoader label="Loading AutoMod configuration…" />;
  if (error) return <ErrorState message={error.message} onRetry={reload} />;

  const update = (patch) => setCfg((c) => ({ ...c, ...patch }));
  const updateSection = (name, patch) => setCfg((c) => ({ ...c, [name]: { ...c[name], ...patch } }));

  async function save() {
    setSaving(true);
    try {
      const payload = {
        enabled: cfg.enabled,
        antiSpam: cfg.antiSpam,
        duplicateMessages: cfg.duplicateMessages,
        mentions: cfg.mentions,
        invites: cfg.invites,
        badWords: cfg.badWords,
        raid: cfg.raid,
        newAccounts: cfg.newAccounts,
        escalation: cfg.escalation,
        exemptRoleIds: cfg.exemptRoleIds,
        exemptChannelIds: cfg.exemptChannelIds,
        allowedDomains: cfg.allowedDomains,
        logChannelId: cfg.logChannelId || null,
      };
      const res = await automodApi.patch(guildId, payload);
      setCfg(res.automod);
      show('AutoMod settings saved');
    } catch (err) {
      show(err.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  function addWord() {
    const w = wordInput.trim().toLowerCase();
    if (!w) return;
    if (!cfg.badWords.words.includes(w)) updateSection('badWords', { words: [...cfg.badWords.words, w] });
    setWordInput('');
  }

  function addDomain() {
    const d = domainInput.trim().toLowerCase();
    if (!d) return;
    if (!cfg.allowedDomains.includes(d)) update('allowedDomains', [...cfg.allowedDomains, d]);
    setDomainInput('');
  }

  const roles = meta.data?.roles ?? [];
  const channels = meta.data?.channels ?? [];

  return (
    <div className="animate-fade-up">
      <PageHeader
        icon={ShieldCheck}
        title="AutoMod"
        description="Automated message filtering, raid detection and escalation. AutoMod never permanently bans — destructive actions stay in human hands."
        actions={
          <button className="btn-primary" onClick={save} disabled={saving}>
            <Save className="h-4 w-4" /> {saving ? 'Saving…' : 'Save changes'}
          </button>
        }
      />

      <div className="card card-pad mb-5 flex items-center justify-between gap-4 border-neon-purple/25">
        <div>
          <h2 className="font-display text-base font-semibold text-white">AutoMod master switch</h2>
          <p className="mt-1 text-xs text-slate-400">
            When disabled, no rules run. Individual rules below can still be pre-configured.
          </p>
        </div>
        <Toggle checked={cfg.enabled} onChange={(v) => update({ enabled: v })} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <RuleCard
          title="Anti-spam"
          description="Delete messages when a member exceeds a message rate."
          enabled={cfg.antiSpam.enabled}
          onToggle={(v) => updateSection('antiSpam', { enabled: v })}
        >
          <Field label="Max messages">
            <NumberInput value={cfg.antiSpam.maxMessages} min={2} max={50} onChange={(v) => updateSection('antiSpam', { maxMessages: v })} />
          </Field>
          <Field label="Within (seconds)">
            <NumberInput value={cfg.antiSpam.windowSeconds} min={1} max={120} onChange={(v) => updateSection('antiSpam', { windowSeconds: v })} />
          </Field>
          <Field label="Action">
            <ActionSelect value={cfg.antiSpam.action} onChange={(v) => updateSection('antiSpam', { action: v })} />
          </Field>
        </RuleCard>

        <RuleCard
          title="Duplicate messages"
          description="Catch members repeating the same message."
          enabled={cfg.duplicateMessages.enabled}
          onToggle={(v) => updateSection('duplicateMessages', { enabled: v })}
        >
          <Field label="Duplicates allowed">
            <NumberInput value={cfg.duplicateMessages.threshold} min={2} max={20} onChange={(v) => updateSection('duplicateMessages', { threshold: v })} />
          </Field>
          <Field label="Within (seconds)">
            <NumberInput value={cfg.duplicateMessages.windowSeconds} min={5} max={300} onChange={(v) => updateSection('duplicateMessages', { windowSeconds: v })} />
          </Field>
          <Field label="Action">
            <ActionSelect value={cfg.duplicateMessages.action} onChange={(v) => updateSection('duplicateMessages', { action: v })} />
          </Field>
        </RuleCard>

        <RuleCard
          title="Excessive mentions"
          description="Flag messages that ping too many users or roles."
          enabled={cfg.mentions.enabled}
          onToggle={(v) => updateSection('mentions', { enabled: v })}
        >
          <Field label="Max mentions">
            <NumberInput value={cfg.mentions.maxMentions} min={1} max={50} onChange={(v) => updateSection('mentions', { maxMentions: v })} />
          </Field>
          <Field label="Action">
            <ActionSelect value={cfg.mentions.action} onChange={(v) => updateSection('mentions', { action: v })} />
          </Field>
        </RuleCard>

        <RuleCard
          title="Invite filtering"
          description="Block Discord invite links (domains in the allow-list are exempt)."
          enabled={cfg.invites.enabled}
          onToggle={(v) => updateSection('invites', { enabled: v })}
        >
          <Field label="Action">
            <ActionSelect value={cfg.invites.action} onChange={(v) => updateSection('invites', { action: v })} />
          </Field>
        </RuleCard>

        <RuleCard
          title="Bad-word filter"
          description="Delete messages containing any configured word."
          enabled={cfg.badWords.enabled}
          onToggle={(v) => updateSection('badWords', { enabled: v })}
        >
          <div className="sm:col-span-2">
            <Field label="Blocked words">
              <div className="flex gap-2">
                <input
                  className="input"
                  placeholder="Add a word and press Enter"
                  value={wordInput}
                  onChange={(e) => setWordInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addWord();
                    }
                  }}
                />
                <button type="button" className="btn-ghost" onClick={addWord}>
                  <Plus className="h-4 w-4" />
                </button>
              </div>
            </Field>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {cfg.badWords.words.length === 0 && <span className="text-xs text-slate-500">No words configured.</span>}
              {cfg.badWords.words.map((w) => (
                <span key={w} className="inline-flex items-center gap-1 rounded-lg bg-red-500/10 px-2 py-1 text-xs text-red-300">
                  {w}
                  <button
                    onClick={() => updateSection('badWords', { words: cfg.badWords.words.filter((x) => x !== w) })}
                    className="opacity-70 hover:opacity-100"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          </div>
          <Field label="Action">
            <ActionSelect value={cfg.badWords.action} onChange={(v) => updateSection('badWords', { action: v })} />
          </Field>
        </RuleCard>

        <RuleCard
          title="Raid detection"
          description="Watch for mass joins and optionally trigger a server lockdown."
          enabled={cfg.raid.enabled}
          onToggle={(v) => updateSection('raid', { enabled: v })}
        >
          <Field label="Joins per minute">
            <NumberInput value={cfg.raid.joinsPerMinute} min={3} max={100} onChange={(v) => updateSection('raid', { joinsPerMinute: v })} />
          </Field>
          <Field label="Action">
            <ActionSelect
              value={cfg.raid.action}
              onChange={(v) => updateSection('raid', { action: v })}
              options={[
                { value: 'notify', label: 'Notify staff' },
                { value: 'lockdown', label: 'Trigger lockdown' },
              ]}
            />
          </Field>
        </RuleCard>

        <RuleCard
          title="New-account restrictions"
          description="Act on members whose Discord account is very new."
          enabled={cfg.newAccounts.enabled}
          onToggle={(v) => updateSection('newAccounts', { enabled: v })}
        >
          <Field label="Minimum account age (days)">
            <NumberInput value={cfg.newAccounts.minAgeDays} min={1} max={365} onChange={(v) => updateSection('newAccounts', { minAgeDays: v })} />
          </Field>
          <Field label="Action">
            <ActionSelect
              value={cfg.newAccounts.action}
              onChange={(v) => updateSection('newAccounts', { action: v })}
              options={[
                { value: 'notify', label: 'Notify staff' },
                { value: 'quarantine', label: 'Quarantine (unverified role)' },
                { value: 'timeout', label: 'Timeout' },
              ]}
            />
          </Field>
          {cfg.newAccounts.action === 'timeout' && (
            <Field label="Timeout duration (seconds)">
              <NumberInput value={cfg.newAccounts.timeoutSeconds} min={30} max={2419200} onChange={(v) => updateSection('newAccounts', { timeoutSeconds: v })} />
            </Field>
          )}
        </RuleCard>

        <div className="card card-pad">
          <h3 className="font-display text-sm font-semibold text-white">Offense escalation</h3>
          <p className="mt-1 text-xs text-slate-400">
            Shared across all rules. Offenses are counted inside the window below.
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <Field label="Warn after N offenses">
              <NumberInput value={cfg.escalation.warnAfter} min={1} max={20} onChange={(v) => updateSection('escalation', { warnAfter: v })} />
            </Field>
            <Field label="Timeout after N offenses">
              <NumberInput value={cfg.escalation.timeoutAfter} min={2} max={50} onChange={(v) => updateSection('escalation', { timeoutAfter: v })} />
            </Field>
            <Field label="Timeout duration (seconds)">
              <NumberInput value={cfg.escalation.timeoutSeconds} min={30} max={2419200} onChange={(v) => updateSection('escalation', { timeoutSeconds: v })} />
            </Field>
            <Field label="Offense window (minutes)">
              <NumberInput value={cfg.escalation.windowMinutes} min={1} max={1440} onChange={(v) => updateSection('escalation', { windowMinutes: v })} />
            </Field>
          </div>
        </div>
      </div>

      <div className="card card-pad mt-4">
        <h3 className="font-display text-sm font-semibold text-white">Exemptions &amp; allow-list</h3>
        <p className="mt-1 text-xs text-slate-400">Exempt roles and channels are ignored by every AutoMod rule.</p>
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <div>
            <span className="label">Exempt roles</span>
            <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto rounded-xl border border-white/[0.06] bg-white/[0.02] p-2">
              {roles.length === 0 && <span className="text-xs text-slate-500">No roles available.</span>}
              {roles.map((r) => {
                const on = cfg.exemptRoleIds.includes(r.id);
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() =>
                      update('exemptRoleIds', on ? cfg.exemptRoleIds.filter((x) => x !== r.id) : [...cfg.exemptRoleIds, r.id])
                    }
                    className={`rounded-lg px-2 py-1 text-xs font-medium transition ${
                      on ? 'bg-neon-purple/20 text-neon-violet ring-1 ring-neon-purple/40' : 'bg-white/[0.04] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {r.name}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <span className="label">Exempt channels</span>
            <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto rounded-xl border border-white/[0.06] bg-white/[0.02] p-2">
              {channels.length === 0 && <span className="text-xs text-slate-500">No channels available.</span>}
              {channels.map((c) => {
                const on = cfg.exemptChannelIds.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() =>
                      update('exemptChannelIds', on ? cfg.exemptChannelIds.filter((x) => x !== c.id) : [...cfg.exemptChannelIds, c.id])
                    }
                    className={`rounded-lg px-2 py-1 text-xs font-medium transition ${
                      on ? 'bg-neon-purple/20 text-neon-violet ring-1 ring-neon-purple/40' : 'bg-white/[0.04] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    #{c.name}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-2">
            <Field label="Allowed domains (exempt from invite filtering)">
              <div className="flex gap-2">
                <input
                  className="input"
                  placeholder="e.g. discord.gg"
                  value={domainInput}
                  onChange={(e) => setDomainInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addDomain();
                    }
                  }}
                />
                <button type="button" className="btn-ghost" onClick={addDomain}>
                  <Plus className="h-4 w-4" />
                </button>
              </div>
            </Field>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {cfg.allowedDomains.length === 0 && <span className="text-xs text-slate-500">No allowed domains.</span>}
              {cfg.allowedDomains.map((d) => (
                <span key={d} className="inline-flex items-center gap-1 rounded-lg bg-blue-500/10 px-2 py-1 text-xs text-blue-300">
                  {d}
                  <button onClick={() => update('allowedDomains', cfg.allowedDomains.filter((x) => x !== d))} className="opacity-70 hover:opacity-100">
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          </div>

          <Field label="AutoMod log channel">
            <select className="input" value={cfg.logChannelId || ''} onChange={(e) => update({ logChannelId: e.target.value || null })}>
              <option value="">Use default logging</option>
              {channels.map((c) => (
                <option key={c.id} value={c.id}>
                  #{c.name}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </div>

      <div className="mt-5 flex justify-end">
        <button className="btn-primary" onClick={save} disabled={saving}>
          <Save className="h-4 w-4" /> {saving ? 'Saving…' : 'Save changes'}
        </button>
      </div>

      <Toast toast={toast} onClose={clear} />
    </div>
  );
}
