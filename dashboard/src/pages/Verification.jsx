import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { BadgeCheck, Save, ShieldCheck } from 'lucide-react';
import { guildApi, welcomeApi } from '../lib/api.js';
import { useAsync, useToast } from '../hooks/useAsync.js';
import { Badge, ErrorState, Field, PageHeader, PageLoader, StatCard, Toggle, Toast } from '../components/ui.jsx';

export default function Verification() {
  const { guildId } = useParams();
  const { toast, show, clear } = useToast();
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);

  const { data, loading, error, reload } = useAsync(() => welcomeApi.getVerification(guildId), [guildId]);
  const meta = useAsync(() => guildApi.meta(guildId), [guildId]);

  useEffect(() => {
    if (data?.verification) setForm(data.verification);
  }, [data]);

  if (loading || !form) return <PageLoader label="Loading verification settings…" />;
  if (error) return <ErrorState message={error.message} onRetry={reload} />;

  const channels = meta.data?.channels ?? [];
  const roles = meta.data?.roles ?? [];
  const update = (patch) => setForm((f) => ({ ...f, ...patch }));

  async function save() {
    setSaving(true);
    try {
      const payload = {
        verifyEnabled: form.verifyEnabled,
        verifyChannelId: form.verifyChannelId || null,
        verifyRoleId: form.verifyRoleId || null,
        unverifiedRoleId: form.unverifiedRoleId || null,
        verifyTitle: form.verifyTitle || null,
        verifyDescription: form.verifyDescription || null,
        verifyButtonLabel: form.verifyButtonLabel || null,
        verifyRulesText: form.verifyRulesText || null,
      };
      const res = await welcomeApi.patchVerification(guildId, payload);
      setForm(res.verification);
      show('Verification settings saved');
    } catch (err) {
      show(err.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="animate-fade-up">
      <PageHeader
        icon={BadgeCheck}
        title="Verification"
        description="Gate your server behind a button. Unverified members are restricted until they accept the rules and verify."
        actions={
          <button className="btn-primary" onClick={save} disabled={saving}>
            <Save className="h-4 w-4" /> {saving ? 'Saving…' : 'Save changes'}
          </button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Verified members" value={(data?.verifiedCount ?? 0).toLocaleString()} icon={BadgeCheck} tone="green" />
        <StatCard label="Status" value={form.verifyEnabled ? 'Enabled' : 'Disabled'} icon={ShieldCheck} tone={form.verifyEnabled ? 'purple' : 'slate'} />
        <StatCard label="Method" value="Button" hint="One-click verify with rules acceptance" icon={ShieldCheck} tone="blue" />
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <div className="card card-pad">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-white">Verification gate</h2>
            <Toggle checked={form.verifyEnabled} onChange={(v) => update({ verifyEnabled: v })} />
          </div>

          <div className="space-y-3">
            <Field label="Verification channel">
              <select className="input" value={form.verifyChannelId || ''} onChange={(e) => update({ verifyChannelId: e.target.value || null })}>
                <option value="">Select a channel…</option>
                {channels.map((c) => (
                  <option key={c.id} value={c.id}>
                    #{c.name}
                  </option>
                ))}
              </select>
            </Field>

            <Field label="Verified role" hint="Granted once a member verifies.">
              <select className="input" value={form.verifyRoleId || ''} onChange={(e) => update({ verifyRoleId: e.target.value || null })}>
                <option value="">Select a role…</option>
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </Field>

            <Field label="Unverified role" hint="Applied to new members until they verify.">
              <select className="input" value={form.unverifiedRoleId || ''} onChange={(e) => update({ unverifiedRoleId: e.target.value || null })}>
                <option value="">None</option>
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        </div>

        <div className="card card-pad">
          <h2 className="mb-4 font-display text-base font-semibold text-white">Panel appearance</h2>
          <div className="space-y-3">
            <Field label="Title">
              <input className="input" value={form.verifyTitle || ''} onChange={(e) => update({ verifyTitle: e.target.value })} />
            </Field>
            <Field label="Description">
              <textarea
                className="input min-h-[80px] resize-y"
                value={form.verifyDescription || ''}
                onChange={(e) => update({ verifyDescription: e.target.value })}
              />
            </Field>
            <Field label="Button label">
              <input className="input" value={form.verifyButtonLabel || ''} onChange={(e) => update({ verifyButtonLabel: e.target.value })} />
            </Field>
            <Field label="Rules text" hint="Shown above the verify button. Members accept these rules by verifying.">
              <textarea
                className="input min-h-[96px] resize-y"
                value={form.verifyRulesText || ''}
                onChange={(e) => update({ verifyRulesText: e.target.value })}
              />
            </Field>
          </div>
        </div>
      </div>

      <div className="card card-pad mt-4">
        <h2 className="mb-3 font-display text-base font-semibold text-white">Panel preview</h2>
        <div className="max-w-xl rounded-xl border border-white/[0.06] bg-ink-850/70 p-5">
          <p className="font-display text-base font-bold text-white">{form.verifyTitle || 'Verification'}</p>
          <p className="mt-1.5 text-sm text-slate-300">{form.verifyDescription || 'Click the button below to verify.'}</p>
          {form.verifyRulesText && (
            <p className="mt-3 whitespace-pre-wrap rounded-lg border border-white/[0.06] bg-white/[0.02] p-3 text-xs text-slate-400">
              {form.verifyRulesText}
            </p>
          )}
          <button className="btn-primary mt-4" disabled>
            {form.verifyButtonLabel || 'Verify'}
          </button>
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
