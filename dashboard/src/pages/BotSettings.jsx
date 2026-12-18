import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  Activity,
  Clock,
  Cpu,
  Hash,
  Plus,
  RefreshCw,
  Save,
  Settings as SettingsIcon,
  Shield,
  Trash2,
  Users,
} from 'lucide-react';
import { guildApi } from '../lib/api.js';
import { useAsync, useToast } from '../hooks/useAsync.js';
import {
  Badge,
  ErrorState,
  Field,
  PageHeader,
  PageLoader,
  Toast,
  Toggle,
} from '../components/ui.jsx';
import { formatDuration, formatNumber } from '../lib/format.js';

const MODULE_META = [
  { key: 'moderation', label: 'Moderation', hint: 'Ban, kick, timeout, warn and case management.' },
  { key: 'automod', label: 'AutoMod', hint: 'Spam, mention, invite, bad-word and raid protection.' },
  { key: 'welcome', label: 'Welcome', hint: 'Welcome / goodbye messages and autoroles.' },
  { key: 'verification', label: 'Verification', hint: 'Button verification gate and unverified restrictions.' },
  { key: 'roles', label: 'Role Management', hint: 'Reaction, button and dropdown role menus.' },
  { key: 'channels', label: 'Channel Management', hint: 'Channel tools, cloning and emergency lockdown.' },
  { key: 'giveaways', label: 'Giveaways', hint: 'Timed giveaways with secure winner selection.' },
  { key: 'tickets', label: 'Tickets', hint: 'Support ticket panels, claiming and transcripts.' },
  { key: 'logging', label: 'Server Logging', hint: 'Audit log events mirrored to Discord and the DB.' },
  { key: 'utility', label: 'Utility', hint: 'Help, info, polls, embeds and diagnostics.' },
];

const LOG_TYPE_META = [
  { key: 'member_join', label: 'Member Joined' },
  { key: 'member_leave', label: 'Member Left' },
  { key: 'message_edit', label: 'Message Edited' },
  { key: 'message_delete', label: 'Message Deleted' },
  { key: 'ban', label: 'Member Banned' },
  { key: 'unban', label: 'Member Unbanned' },
  { key: 'kick', label: 'Member Kicked' },
  { key: 'timeout', label: 'Member Timed Out' },
  { key: 'role_change', label: 'Role Change' },
  { key: 'channel_create', label: 'Channel Created' },
  { key: 'channel_delete', label: 'Channel Deleted' },
  { key: 'permission_change', label: 'Permissions Changed' },
  { key: 'giveaway', label: 'Giveaway Events' },
  { key: 'ticket', label: 'Ticket Events' },
  { key: 'verification', label: 'Verification Events' },
  { key: 'moderation', label: 'Moderation Actions' },
  { key: 'automod', label: 'AutoMod Actions' },
];

const THRESHOLD_ACTIONS = [
  { value: 'notify', label: 'Notify staff only' },
  { value: 'timeout', label: 'Timeout member' },
  { value: 'kick', label: 'Kick member' },
  { value: 'ban', label: 'Ban member' },
];

const TIMEZONES = [
  'UTC',
  'Europe/London',
  'Europe/Berlin',
  'Europe/Paris',
  'Europe/Moscow',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'America/Sao_Paulo',
  'Asia/Dubai',
  'Asia/Kolkata',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Asia/Shanghai',
  'Australia/Sydney',
];

const LOCALES = [
  { value: 'en-US', label: 'English (US)' },
  { value: 'en-GB', label: 'English (UK)' },
  { value: 'de-DE', label: 'Deutsch' },
  { value: 'fr-FR', label: 'Français' },
  { value: 'es-ES', label: 'Español' },
  { value: 'pt-BR', label: 'Português (Brasil)' },
  { value: 'ru-RU', label: 'Русский' },
  { value: 'ja-JP', label: '日本語' },
];

function RoleMultiSelect({ roles, selected, onChange, emptyLabel }) {
  const selectedSet = useMemo(() => new Set(selected ?? []), [selected]);

  function toggle(id) {
    const next = new Set(selectedSet);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChange([...next]);
  }

  if (!roles.length) {
    return <p className="text-sm text-slate-500">{emptyLabel}</p>;
  }

  return (
    <div className="max-h-56 space-y-1 overflow-y-auto rounded-xl border border-white/[0.06] bg-white/[0.02] p-2">
      {roles.map((role) => {
        const active = selectedSet.has(role.id);
        return (
          <button
            key={role.id}
            type="button"
            onClick={() => toggle(role.id)}
            className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm transition ${
              active ? 'bg-neon-purple/15 text-white' : 'text-slate-300 hover:bg-white/[0.04]'
            }`}
          >
            <span className="flex items-center gap-2 truncate">
              <span
                className="h-3 w-3 shrink-0 rounded-full"
                style={{ backgroundColor: role.color && role.color !== '#000000' ? role.color : '#64748b' }}
              />
              <span className="truncate">{role.name}</span>
            </span>
            {active ? <Badge tone="purple">Selected</Badge> : null}
          </button>
        );
      })}
    </div>
  );
}

export default function BotSettings() {
  const { guildId } = useParams();
  const { toast, show, clear } = useToast();

  const { data, loading, error, reload } = useAsync(
    async () => {
      const [settingsRes, metaRes, botRes] = await Promise.all([
        guildApi.settings(guildId),
        guildApi.meta(guildId),
        guildApi.bot(guildId),
      ]);
      return { settings: settingsRes.settings, meta: metaRes, bot: botRes };
    },
    [guildId],
  );

  const [modules, setModules] = useState({});
  const [logChannels, setLogChannels] = useState({});
  const [thresholds, setThresholds] = useState([]);
  const [protectedRoleIds, setProtectedRoleIds] = useState([]);
  const [moderatorRoleIds, setModeratorRoleIds] = useState([]);
  const [timezone, setTimezone] = useState('UTC');
  const [locale, setLocale] = useState('en-US');
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (!data?.settings) return;
    const s = data.settings;
    setModules({ ...(s.modules ?? {}) });
    setLogChannels({ ...(s.logChannels ?? {}) });
    setThresholds(Array.isArray(s.warningThresholds) ? s.warningThresholds.map((t) => ({ ...t })) : []);
    setProtectedRoleIds(Array.isArray(s.protectedRoleIds) ? [...s.protectedRoleIds] : []);
    setModeratorRoleIds(Array.isArray(s.moderatorRoleIds) ? [...s.moderatorRoleIds] : []);
    setTimezone(s.timezone || 'UTC');
    setLocale(s.locale || 'en-US');
    setDirty(false);
  }, [data]);

  function markDirty() {
    setDirty(true);
  }

  function toggleModule(key) {
    setModules((prev) => ({ ...prev, [key]: !prev[key] }));
    markDirty();
  }

  function setLogChannel(key, value) {
    setLogChannels((prev) => {
      const next = { ...prev };
      if (!value) delete next[key];
      else next[key] = value;
      return next;
    });
    markDirty();
  }

  function addThreshold() {
    setThresholds((prev) => [...prev, { count: (prev.at(-1)?.count ?? 0) + 1, action: 'notify', durationSeconds: 0 }]);
    markDirty();
  }

  function updateThreshold(index, patch) {
    setThresholds((prev) => prev.map((t, i) => (i === index ? { ...t, ...patch } : t)));
    markDirty();
  }

  function removeThreshold(index) {
    setThresholds((prev) => prev.filter((_, i) => i !== index));
    markDirty();
  }

  async function save() {
    setSaving(true);
    try {
      const payload = {
        modules,
        logChannels,
        warningThresholds: thresholds
          .filter((t) => Number.isFinite(Number(t.count)) && Number(t.count) >= 1)
          .map((t) => ({
            count: Math.min(100, Math.max(1, Math.round(Number(t.count)))),
            action: t.action,
            ...(t.action === 'timeout'
              ? { durationSeconds: Math.max(0, Math.round(Number(t.durationSeconds) || 0)) }
              : {}),
          })),
        protectedRoleIds,
        moderatorRoleIds,
        timezone,
        locale,
      };
      const res = await guildApi.patchSettings(guildId, payload);
      if (res?.settings) {
        setModules({ ...(res.settings.modules ?? {}) });
        setLogChannels({ ...(res.settings.logChannels ?? {}) });
      }
      setDirty(false);
      show('Settings saved');
    } catch (err) {
      show(err.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <PageLoader label="Loading settings…" />;
  if (error) return <ErrorState message={error.message} onRetry={reload} />;

  const roles = data?.meta?.roles ?? [];
  const channels = (data?.meta?.channels ?? []).filter((c) => c.type !== 4 && c.type !== 2);
  const bot = data?.bot?.bot ?? {};
  const guildInfo = data?.bot?.guild ?? null;

  return (
    <div className="animate-fade-up">
      <PageHeader
        icon={SettingsIcon}
        title="Bot Settings"
        description="Module toggles, log routing, warning escalation, protected roles and diagnostics."
        actions={
          <div className="flex items-center gap-2">
            <button onClick={reload} className="btn-ghost btn-sm">
              <RefreshCw className="h-4 w-4" /> Refresh
            </button>
            <button onClick={save} disabled={saving || !dirty} className="btn-primary btn-sm">
              <Save className="h-4 w-4" /> {saving ? 'Saving…' : dirty ? 'Save changes' : 'Saved'}
            </button>
          </div>
        }
      />

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          {/* Modules */}
          <section className="card card-pad">
            <div className="mb-4 flex items-center gap-2">
              <Shield className="h-4 w-4 text-neon-violet" />
              <h2 className="font-display text-base font-semibold text-white">Modules</h2>
            </div>
            <p className="mb-4 text-sm text-slate-400">
              Disable a module to stop its commands and event listeners from responding in this server.
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              {MODULE_META.map((m) => (
                <div
                  key={m.key}
                  className="flex items-start justify-between gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] px-4 py-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-white">{m.label}</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{m.hint}</p>
                  </div>
                  <Toggle checked={Boolean(modules[m.key])} onChange={() => toggleModule(m.key)} />
                </div>
              ))}
            </div>
          </section>

          {/* Log channels */}
          <section className="card card-pad">
            <div className="mb-4 flex items-center gap-2">
              <Hash className="h-4 w-4 text-neon-cyan" />
              <h2 className="font-display text-base font-semibold text-white">Log Channel Routing</h2>
            </div>
            <p className="mb-4 text-sm text-slate-400">
              Choose where each event type is mirrored in Discord. Every event is also stored in the database
              and visible on the Logs page.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              {LOG_TYPE_META.map((t) => (
                <Field key={t.key} label={t.label}>
                  <select
                    className="input"
                    value={logChannels[t.key] ?? ''}
                    onChange={(e) => setLogChannel(t.key, e.target.value)}
                  >
                    <option value="">— Disabled —</option>
                    {channels.map((c) => (
                      <option key={c.id} value={c.id}>
                        #{c.name}
                      </option>
                    ))}
                  </select>
                </Field>
              ))}
            </div>
          </section>

          {/* Warning thresholds */}
          <section className="card card-pad">
            <div className="mb-4 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-neon-pink" />
                <h2 className="font-display text-base font-semibold text-white">Warning Escalation</h2>
              </div>
              <button type="button" onClick={addThreshold} className="btn-ghost btn-sm">
                <Plus className="h-4 w-4" /> Add threshold
              </button>
            </div>
            <p className="mb-4 text-sm text-slate-400">
              When a member reaches a warning count, the matching action is applied automatically. Thresholds
              are evaluated in order.
            </p>
            {thresholds.length === 0 ? (
              <p className="rounded-xl border border-dashed border-white/10 px-4 py-6 text-center text-sm text-slate-500">
                No escalation thresholds configured. Warnings are recorded but no automatic action is taken.
              </p>
            ) : (
              <div className="space-y-2">
                {thresholds.map((t, index) => (
                  <div
                    key={index}
                    className="flex flex-wrap items-end gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] p-3"
                  >
                    <div className="w-24">
                      <Field label="Warnings">
                        <input
                          type="number"
                          min="1"
                          max="100"
                          className="input"
                          value={t.count ?? 1}
                          onChange={(e) => updateThreshold(index, { count: Number(e.target.value) })}
                        />
                      </Field>
                    </div>
                    <div className="min-w-[160px] flex-1">
                      <Field label="Action">
                        <select
                          className="input"
                          value={t.action ?? 'notify'}
                          onChange={(e) => updateThreshold(index, { action: e.target.value })}
                        >
                          {THRESHOLD_ACTIONS.map((a) => (
                            <option key={a.value} value={a.value}>
                              {a.label}
                            </option>
                          ))}
                        </select>
                      </Field>
                    </div>
                    {t.action === 'timeout' ? (
                      <div className="w-32">
                        <Field label="Timeout (sec)">
                          <input
                            type="number"
                            min="0"
                            className="input"
                            value={t.durationSeconds ?? 0}
                            onChange={(e) => updateThreshold(index, { durationSeconds: Number(e.target.value) })}
                          />
                        </Field>
                      </div>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => removeThreshold(index)}
                      className="btn-ghost btn-sm mb-0.5 text-red-300 hover:bg-red-500/10"
                      aria-label="Remove threshold"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Roles + locale */}
          <section className="card card-pad">
            <div className="mb-4 flex items-center gap-2">
              <Users className="h-4 w-4 text-neon-blue" />
              <h2 className="font-display text-base font-semibold text-white">Roles &amp; Localization</h2>
            </div>

            <div className="grid gap-5 sm:grid-cols-2">
              <Field
                label="Protected roles"
                hint="Members with these roles cannot be moderated by anyone below them, even by moderators."
              >
                <RoleMultiSelect
                  roles={roles}
                  selected={protectedRoleIds}
                  onChange={(next) => {
                    setProtectedRoleIds(next);
                    markDirty();
                  }}
                  emptyLabel="No assignable roles found."
                />
              </Field>

              <Field
                label="Moderator roles"
                hint="Members with these roles are treated as staff for moderation and ticket access."
              >
                <RoleMultiSelect
                  roles={roles}
                  selected={moderatorRoleIds}
                  onChange={(next) => {
                    setModeratorRoleIds(next);
                    markDirty();
                  }}
                  emptyLabel="No assignable roles found."
                />
              </Field>
            </div>

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <Field label="Timezone" hint="Used when rendering dates and scheduled events.">
                <select
                  className="input"
                  value={timezone}
                  onChange={(e) => {
                    setTimezone(e.target.value);
                    markDirty();
                  }}
                >
                  {TIMEZONES.map((tz) => (
                    <option key={tz} value={tz}>
                      {tz}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Locale" hint="Language used for bot responses and formatting.">
                <select
                  className="input"
                  value={locale}
                  onChange={(e) => {
                    setLocale(e.target.value);
                    markDirty();
                  }}
                >
                  {LOCALES.map((l) => (
                    <option key={l.value} value={l.value}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
          </section>
        </div>

        {/* Diagnostics */}
        <div className="space-y-5">
          <section className="card card-pad">
            <div className="mb-4 flex items-center gap-2">
              <Cpu className="h-4 w-4 text-neon-violet" />
              <h2 className="font-display text-base font-semibold text-white">Bot Diagnostics</h2>
            </div>
            <dl className="space-y-3 text-sm">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-slate-400">Status</dt>
                <dd>
                  {bot.username ? (
                    <Badge tone="green">Online</Badge>
                  ) : (
                    <Badge tone="red">Offline</Badge>
                  )}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-slate-400">Bot user</dt>
                <dd className="truncate font-mono text-xs text-slate-200">{bot.username ?? '—'}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-slate-400">Gateway ping</dt>
                <dd className="font-mono text-xs text-slate-200">
                  {bot.ping == null ? '—' : `${Math.round(bot.ping)} ms`}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-slate-400">Uptime</dt>
                <dd className="font-mono text-xs text-slate-200">
                  {bot.uptimeSeconds == null ? '—' : formatDuration(bot.uptimeSeconds)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-slate-400">Servers</dt>
                <dd className="font-mono text-xs text-slate-200">{formatNumber(bot.guildCount ?? 0)}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-slate-400">Commands loaded</dt>
                <dd className="font-mono text-xs text-slate-200">{formatNumber(bot.commandCount ?? 0)}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-slate-400">Memory (RSS)</dt>
                <dd className="font-mono text-xs text-slate-200">
                  {bot.memoryMb == null ? '—' : `${bot.memoryMb} MB`}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-slate-400">Node.js</dt>
                <dd className="font-mono text-xs text-slate-200">{bot.nodeVersion ?? '—'}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-slate-400">Scheduler</dt>
                <dd>
                  {bot.scheduler?.running ? (
                    <Badge tone="green">Running</Badge>
                  ) : (
                    <Badge tone="slate">Idle</Badge>
                  )}
                </dd>
              </div>
            </dl>
          </section>

          <section className="card card-pad">
            <div className="mb-4 flex items-center gap-2">
              <Clock className="h-4 w-4 text-neon-cyan" />
              <h2 className="font-display text-base font-semibold text-white">Server Presence</h2>
            </div>
            {guildInfo ? (
              <dl className="space-y-3 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-slate-400">Server</dt>
                  <dd className="truncate text-slate-200">{guildInfo.name}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-slate-400">Members</dt>
                  <dd className="font-mono text-xs text-slate-200">
                    {formatNumber(guildInfo.memberCount ?? 0)}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-slate-400">Highest role</dt>
                  <dd className="truncate text-slate-200">{guildInfo.botHighestRole ?? '—'}</dd>
                </div>
                <div>
                  <dt className="mb-2 text-slate-400">Granted permissions</dt>
                  <dd className="flex flex-wrap gap-1">
                    {(guildInfo.botPermissions ?? []).length ? (
                      guildInfo.botPermissions.map((p) => (
                        <span
                          key={p}
                          className="rounded-md bg-white/[0.04] px-2 py-0.5 font-mono text-[10px] uppercase tracking-wide text-slate-400"
                        >
                          {p}
                        </span>
                      ))
                    ) : (
                      <span className="text-xs text-slate-500">No permissions reported.</span>
                    )}
                  </dd>
                </div>
              </dl>
            ) : (
              <p className="text-sm text-slate-500">
                The bot is not currently connected to this server, so live presence data is unavailable.
              </p>
            )}
          </section>

          <section className="card card-pad">
            <h2 className="mb-2 font-display text-base font-semibold text-white">Danger Zone</h2>
            <p className="text-sm text-slate-400">
              Disabling the Logging module stops Discord log mirroring, but events are still written to the
              database for the Logs page.
            </p>
          </section>
        </div>
      </div>

      <Toast toast={toast} onClose={clear} />
    </div>
  );
}
