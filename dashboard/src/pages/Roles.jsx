import { useParams } from 'react-router-dom';
import { RefreshCw, Trash2, Users } from 'lucide-react';
import { rolesApi } from '../lib/api.js';
import { useAsync, useToast } from '../hooks/useAsync.js';
import { Badge, EmptyState, ErrorState, PageHeader, PageLoader, Toggle, Toast } from '../components/ui.jsx';
import { formatDate, humanizeType } from '../lib/format.js';

const TYPE_TONE = { reaction: 'blue', button: 'purple', menu: 'green' };

export default function Roles() {
  const { guildId } = useParams();
  const { toast, show, clear } = useToast();
  const { data, loading, error, reload } = useAsync(() => rolesApi.list(guildId), [guildId]);

  async function toggleActive(menu, active) {
    try {
      await rolesApi.patch(guildId, menu.id, { active });
      show(active ? 'Role menu enabled' : 'Role menu disabled');
      reload();
    } catch (err) {
      show(err.message, 'error');
    }
  }

  async function remove(menu) {
    if (!window.confirm(`Delete the role menu “${menu.name}”? Members will no longer be able to use it.`)) return;
    try {
      await rolesApi.remove(guildId, menu.id);
      show('Role menu deleted');
      reload();
    } catch (err) {
      show(err.message, 'error');
    }
  }

  if (loading) return <PageLoader label="Loading role menus…" />;
  if (error) return <ErrorState message={error.message} onRetry={reload} />;

  const menus = data?.roleMenus ?? [];

  return (
    <div className="animate-fade-up">
      <PageHeader
        icon={Users}
        title="Roles"
        description="Self-assignable role menus created with /role reaction, /role button or /role menu. Manage their state and options here."
        actions={
          <button onClick={reload} className="btn-ghost btn-sm">
            <RefreshCw className="h-4 w-4" /> Refresh
          </button>
        }
      />

      {menus.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={Users}
            title="No role menus yet"
            description="Create one in Discord with /role button, /role reaction or /role menu, then post it to a channel."
          />
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {menus.map((menu) => (
            <div key={menu.id} className="card card-pad">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-display text-base font-semibold text-white">{menu.name}</h3>
                    <Badge tone={TYPE_TONE[menu.type] ?? 'slate'}>{humanizeType(menu.type)}</Badge>
                    {!menu.active && <Badge tone="slate">Disabled</Badge>}
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    Created {formatDate(menu.createdAt)} · {menu.options?.length ?? 0} option(s)
                    {menu.maxRoles > 0 && ` · max ${menu.maxRoles} per member`}
                  </p>
                </div>
                <Toggle checked={menu.active} onChange={(v) => toggleActive(menu, v)} />
              </div>

              <div className="mt-4 flex flex-wrap gap-1.5">
                {(menu.options ?? []).map((opt) => (
                  <span
                    key={opt.roleId}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.06] bg-white/[0.03] px-2 py-1 text-xs text-slate-300"
                  >
                    {opt.emoji && <span>{opt.emoji}</span>}
                    {opt.label || opt.roleId}
                  </span>
                ))}
                {(menu.options ?? []).length === 0 && <span className="text-xs text-slate-500">No options configured.</span>}
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-white/[0.06] pt-3 text-xs text-slate-500">
                <span>{menu.channelId ? `Channel ${menu.channelId}` : 'No channel linked'}</span>
                <button className="btn-danger btn-sm" onClick={() => remove(menu)}>
                  <Trash2 className="h-3.5 w-3.5" /> Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Toast toast={toast} onClose={clear} />
    </div>
  );
}
