import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Eye, Save, UserPlus } from 'lucide-react';
import { guildApi, welcomeApi } from '../lib/api.js';
import { useAsync, useToast } from '../hooks/useAsync.js';
import { ErrorState, Field, PageHeader, PageLoader, Toggle, Toast } from '../components/ui.jsx';

function renderPreview(text, guildName = 'Your Server') {
  return String(text || '')
    .replaceAll('{user}', '@NewMember')
    .replaceAll('{username}', 'NewMember')
    .replaceAll('{tag}', 'NewMember#0001')
    .replaceAll('{server}', guildName)
    .replaceAll('{memberCount}', '1,234');
}

export default function Welcome() {
  const { guildId } = useParams();
  const { toast, show, clear } = useToast();
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState(false);

  const { data, loading, error, reload } = useAsync(() => welcomeApi.get(guildId), [guildId]);
  const meta = useAsync(() => guildApi.meta(guildId), [guildId]);
  const overview = useAsync(() => guildApi.overview(guildId), [guildId]);

  useEffect(() => {
    if (data?.welcome) setForm(data.welcome);
  }, [data]);

  if (loading || !form) return <PageLoader label="Loading welcome settings…" />;
  if (error) return <ErrorState message={error.message} onRetry={reload} />;

  const channels = meta.data?.channels ?? [];
  const roles = meta.data?.roles ?? [];
  const guildName = overview.data?.guild?.name ?? 'Your Server';

  const update = (patch) => setForm((f) => ({ ...f, ...patch }));

  async function save() {
    setSaving(true);
    try {
      const payload = {
        welcomeEnabled: form.welcomeEnabled,
        welcomeChannelId: form.welcomeChannelId || null,
        welcomeMessage: form.welcomeMessage || null,
        mentionMember: form.mentionMember,
        showMemberCount: form.showMemberCount,
        dmEnabled: form.dmEnabled,
        dmMessage: form.dmMessage || null,
        goodbyeEnabled: form.goodbyeEnabled,
        goodbyeChannelId: form.goodbyeChannelId || null,
        goodbyeMessage: form.goodbyeMessage || null,
        autoroleIds: form.autoroleIds ?? [],
      };
      const res = await welcomeApi.patch(guildId, payload);
      setForm(res.welcome);
      show('Welcome settings saved');
    } catch (err) {
      show(err.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  function toggleAutorole(roleId) {
    const ids = form.autoroleIds ?? [];
    update({ autoroleIds: ids.includes(roleId) ? ids.filter((x) => x !== roleId) : [...ids, roleId] });
  }

  return (
    <div className="animate-fade-up">
      <PageHeader
        icon={UserPlus}
        title="Welcome & Goodbye"
        description="Greet new members with customizable messages and embeds, assign autoroles, and send a friendly farewell when someone leaves."
        actions={
          <button className="btn-primary" onClick={save} disabled={saving}>
            <Save className="h-4 w-4" /> {saving ? 'Saving…' : 'Save changes'}
          </button>
        }
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card card-pad">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-white">Welcome message</h2>
            <Toggle checked={form.welcomeEnabled} onChange={(v) => update({ welcomeEnabled: v })} />
          </div>

          <div className="space-y-3">
            <Field label="Welcome channel">
              <select className="input" value={form.welcomeChannelId || ''} onChange={(e) => update({ welcomeChannelId: e.target.value || null })}>
                <option value="">Select a channel…</option>
                {channels.map((c) => (
                  <option key={c.id} value={c.id}>
                    #{c.name}
                  </option>
                ))}
              </select>
            </Field>

            <Field
              label="Message"
              hint="Placeholders: {user} {username} {tag} {server} {memberCount}"
            >
              <textarea
                className="input min-h-[96px] resize-y"
                value={form.welcomeMessage || ''}
                onChange={(e) => update({ welcomeMessage: e.target.value })}
              />
            </Field>

            <div className="flex flex-wrap gap-4">
              <label className="flex items-center gap-2 text-sm text-slate-300">
                <Toggle checked={form.mentionMember} onChange={(v) => update({ mentionMember: v })} />
                Mention member
              </label>
              <label className="flex items-center gap-2 text-sm text-slate-300">
                <Toggle checked={form.showMemberCount} onChange={(v) => update({ showMemberCount: v })} />
                Show member count
              </label>
            </div>

            <button className="btn-ghost btn-sm" onClick={() => setPreview((v) => !v)}>
              <Eye className="h-4 w-4" /> {preview ? 'Hide preview' : 'Show preview'}
            </button>

            {preview && (
              <div className="rounded-xl border border-white/[0.06] bg-ink-850/70 p-4">
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Preview</p>
                {form.mentionMember && <p className="mb-1 text-sm text-neon-violet">@NewMember</p>}
                <p className="whitespace-pre-wrap text-sm text-slate-200">{renderPreview(form.welcomeMessage, guildName)}</p>
              </div>
            )}
          </div>
        </div>

        <div className="space-y-4">
          <div className="card card-pad">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-white">Welcome DM</h2>
              <Toggle checked={form.dmEnabled} onChange={(v) => update({ dmEnabled: v })} />
            </div>
            <Field label="DM message" hint="Sent privately to the member when they join.">
              <textarea
                className="input min-h-[80px] resize-y"
                value={form.dmMessage || ''}
                onChange={(e) => update({ dmMessage: e.target.value })}
              />
            </Field>
          </div>

          <div className="card card-pad">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-white">Goodbye message</h2>
              <Toggle checked={form.goodbyeEnabled} onChange={(v) => update({ goodbyeEnabled: v })} />
            </div>
            <div className="space-y-3">
              <Field label="Goodbye channel">
                <select className="input" value={form.goodbyeChannelId || ''} onChange={(e) => update({ goodbyeChannelId: e.target.value || null })}>
                  <option value="">Select a channel…</option>
                  {channels.map((c) => (
                    <option key={c.id} value={c.id}>
                      #{c.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Message">
                <textarea
                  className="input min-h-[80px] resize-y"
                  value={form.goodbyeMessage || ''}
                  onChange={(e) => update({ goodbyeMessage: e.target.value })}
                />
              </Field>
            </div>
          </div>
        </div>
      </div>

      <div className="card card-pad mt-4">
        <h2 className="font-display text-base font-semibold text-white">Autoroles</h2>
        <p className="mt-1 text-xs text-slate-400">
          Roles granted automatically on join. If verification is enabled, autoroles are applied after the member verifies.
        </p>
        <div className="mt-4 flex flex-wrap gap-1.5">
          {roles.length === 0 && <span className="text-xs text-slate-500">No assignable roles found.</span>}
          {roles.map((r) => {
            const on = (form.autoroleIds ?? []).includes(r.id);
            return (
              <button
                key={r.id}
                type="button"
                onClick={() => toggleAutorole(r.id)}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                  on
                    ? 'bg-neon-purple/20 text-neon-violet ring-1 ring-neon-purple/40'
                    : 'bg-white/[0.04] text-slate-400 hover:text-slate-200'
                }`}
              >
                {r.name}
              </button>
            );
          })}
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
