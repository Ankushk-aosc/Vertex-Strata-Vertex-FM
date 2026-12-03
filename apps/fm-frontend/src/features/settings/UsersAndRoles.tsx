import React, { useCallback, useEffect, useState } from 'react';
import { Plus, X, UserPlus, Search } from 'lucide-react';
import { DataTable } from '../../components/ui/DataTable';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { Toast } from '../../components/ui/Toast';
import { problemText } from '../../lib/apiClient';
import {
  createInvite,
  deactivateMember,
  fetchInvites,
  fetchMembers,
  fetchRoleCatalogue,
  INVITABLE_ROLES,
  inviteRoles,
  inviteState,
  reactivateMember,
  replaceMemberRoles,
  roleInputsOf,
  roleText,
  SCOPED_ONLY_ROLES,
  scopeText,
  type ApiInvite,
  type ApiMember,
  type ApiRoleAssignment,
  type ApiRoleCatalogueItem,
} from '../../lib/adminApi';
import { useCan } from '../../lib/myPermissions';

const inputCls = 'w-full px-3 py-2 border border-[#CBD5E1] rounded-lg text-xs font-semibold focus:outline-none focus:border-[#00B5A4]';
const smallBtn = 'px-2 py-1 rounded-lg border border-[#D5E5F2] bg-white hover:bg-[#F4F8FC] text-[#102747] font-bold text-[11px] disabled:opacity-50';
/** Roles this screen grants tenant-wide (fm_client needs a client or property scope it has no picker for). */
const GRANTABLE = INVITABLE_ROLES.filter((r) => !SCOPED_ONLY_ROLES.has(r));

const Modal: React.FC<{ title: string; onClose: () => void; children: React.ReactNode }> = ({ title, onClose, children }) => (
  <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#08294A]/60 backdrop-blur-xs p-4 overflow-y-auto" role="dialog" aria-modal="true" aria-label={title}>
    <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-[#CBD5E1] overflow-hidden my-8">
      <div className="px-5 py-4 bg-[#08294A] text-white flex items-center justify-between">
        <div className="flex items-center gap-2">
          <UserPlus className="w-5 h-5 text-[#00B5A4]" />
          <h3 className="font-bold text-sm">{title}</h3>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="text-white/70 hover:text-white p-1">
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="p-5 space-y-4 text-xs">{children}</div>
    </div>
  </div>
);

/** Tenant members, their role assignments and invites (SEC-19 admin API, platform.user.manage). */
export const UsersAndRoles: React.FC = () => {
  const { can, loaded } = useCan();
  const allowed = can('platform.user.manage');
  const [members, setMembers] = useState<ApiMember[] | null>(null);
  const [invites, setInvites] = useState<ApiInvite[]>([]);
  const [catalogue, setCatalogue] = useState<ApiRoleCatalogueItem[]>([]);
  const [q, setQ] = useState('');
  /** The search actually sent: applied on submit, not on every keystroke. */
  const [applied, setApplied] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [editing, setEditing] = useState<ApiMember | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [m, i, c] = await Promise.all([fetchMembers({ q: applied || undefined }), fetchInvites(), fetchRoleCatalogue()]);
      setMembers(m.data);
      setInvites(i);
      setCatalogue(c);
    } catch (e) {
      setError(problemText(e, 'Users could not be loaded.'));
    }
  }, [applied]);

  useEffect(() => {
    if (allowed) void load();
  }, [allowed, load]);

  const setStatus = async (m: ApiMember, to: 'active' | 'deactivated') => {
    setBusyId(m.membershipId);
    setError(null);
    try {
      await (to === 'deactivated' ? deactivateMember(m.membershipId) : reactivateMember(m.membershipId));
      setToastMessage(`${m.displayName} ${to === 'deactivated' ? 'deactivated' : 'reactivated'}.`);
      await load();
    } catch (e) {
      setError(problemText(e, 'The user could not be updated.'));
    } finally {
      setBusyId(null);
    }
  };

  if (loaded && !allowed) {
    return (
      <div className="bg-white rounded-lg border border-slate-200 p-6 text-xs text-slate-600" role="status">
        You do not have access to user administration. It needs the platform.user.manage permission (tenant admin).
      </div>
    );
  }

  const pendingInvites = invites.filter((i) => inviteState(i) === 'pending');

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 font-sans">Users & Roles Access Control</h1>
          <p className="text-xs text-slate-500 mt-0.5">Members of this organisation, their roles and scopes, and open invitations</p>
        </div>
        <div className="flex items-center gap-2">
          <form
            className="relative"
            onSubmit={(e) => {
              e.preventDefault();
              setApplied(q.trim());
            }}
          >
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-2 text-slate-400" />
            <input aria-label="Search users" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or email" className="pl-8 pr-3 py-1.5 border border-[#CBD5E1] rounded-lg text-xs w-52" />
          </form>
          <button
            type="button"
            onClick={() => setInviteOpen(true)}
            className="flex items-center gap-1.5 px-3.5 py-1.5 bg-[#00B5A4] hover:bg-[#008F87] text-white rounded-lg text-xs font-bold shadow-2xs transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Invite User</span>
          </button>
        </div>
      </div>

      {error && (
        <p role="alert" className="p-2.5 rounded-lg border border-red-200 bg-red-50 text-xs text-red-700 font-medium">
          {error}
        </p>
      )}
      {!members && !error && <p className="text-xs text-slate-500">Loading users…</p>}

      {members && (
        <DataTable
          data={members}
          keyExtractor={(m) => m.membershipId}
          emptyState={<span className="text-xs text-slate-500">No users match.</span>}
          columns={[
            { key: 'displayName', header: 'User Name' },
            { key: 'email', header: 'Email Address', render: (m) => m.email ?? '—' },
            {
              key: 'roles',
              header: 'Roles & Scope',
              render: (m) =>
                m.roles.length ? (
                  <div className="space-y-0.5">
                    {m.roles.map((r, i) => (
                      <div key={r.id ?? i}>
                        <span className="font-bold">{roleText(r.role, catalogue)}</span> <span className="text-slate-500">· {scopeText(r)}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <span className="text-slate-500">No roles</span>
                ),
            },
            { key: 'lastLoginAt', header: 'Last Sign-in', render: (m) => (m.lastLoginAt ? new Date(m.lastLoginAt).toLocaleString('en-AU') : 'Never') },
            { key: 'status', header: 'Status', render: (m) => <StatusBadge status={m.status} /> },
            {
              key: 'actions',
              header: 'Actions',
              render: (m) => (
                <div className="flex gap-1.5" onClick={(e) => e.stopPropagation()}>
                  <button type="button" className={smallBtn} disabled={busyId === m.membershipId} onClick={() => setEditing(m)}>
                    Edit roles
                  </button>
                  {m.status === 'active' ? (
                    <button type="button" className={smallBtn} disabled={busyId === m.membershipId} onClick={() => void setStatus(m, 'deactivated')}>
                      Deactivate
                    </button>
                  ) : (
                    <button type="button" className={smallBtn} disabled={busyId === m.membershipId} onClick={() => void setStatus(m, 'active')}>
                      Reactivate
                    </button>
                  )}
                </div>
              ),
            },
          ]}
        />
      )}

      {members && (
        <div className="bg-white rounded-lg border border-slate-200 p-4 text-xs">
          <h2 className="text-sm font-bold text-[#102747] mb-2">Invitations ({pendingInvites.length} pending)</h2>
          {invites.length === 0 ? (
            <p className="text-slate-500">No invitations have been sent.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {invites.map((i) => (
                <li key={i.id} className="py-1.5 flex items-center justify-between gap-3">
                  <span>
                    <span className="font-bold">{i.name}</span> · {i.email} · {inviteRoles(i).map((r) => roleText(r.role, catalogue)).join(', ') || '—'}
                  </span>
                  <StatusBadge status={inviteState(i)} />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {inviteOpen && (
        <InviteModal
          catalogue={catalogue}
          onClose={() => setInviteOpen(false)}
          onSent={(email) => {
            setInviteOpen(false);
            setToastMessage(`Invitation sent to ${email}.`);
            void load();
          }}
        />
      )}

      {editing && (
        <RolesModal
          member={editing}
          catalogue={catalogue}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setToastMessage(`Roles updated for ${editing.displayName}.`);
            setEditing(null);
            void load();
          }}
        />
      )}

      {toastMessage && <Toast message={toastMessage} type="success" onClose={() => setToastMessage(null)} />}
    </div>
  );
};

const InviteModal: React.FC<{ catalogue: ApiRoleCatalogueItem[]; onClose: () => void; onSent: (email: string) => void }> = ({ catalogue, onClose, onSent }) => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<string>('fm_coordinator');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const sent = await createInvite({ name: name.trim(), email: email.trim(), roles: [{ role, scopeType: 'tenant' }] });
      onSent(sent.email);
    } catch (err) {
      setError(problemText(err, 'The invitation could not be sent.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title="Invite User" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label htmlFor="inv-name" className="block text-[11px] font-bold text-[#102747] mb-1">Full Name</label>
          <input id="inv-name" type="text" required value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
        </div>
        <div>
          <label htmlFor="inv-email" className="block text-[11px] font-bold text-[#102747] mb-1">Email Address</label>
          <input id="inv-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls} />
        </div>
        <div>
          <label htmlFor="inv-role" className="block text-[11px] font-bold text-[#102747] mb-1">Role (whole organisation)</label>
          <select id="inv-role" value={role} onChange={(e) => setRole(e.target.value)} className={inputCls}>
            {GRANTABLE.map((r) => (
              <option key={r} value={r}>
                {roleText(r, catalogue)}
              </option>
            ))}
          </select>
          <p className="mt-1 text-[11px] text-slate-500">Client users (scoped to a client or property) cannot be invited from this screen yet.</p>
        </div>
        {error && (
          <p role="alert" className="p-2 rounded-lg border border-red-200 bg-red-50 text-red-700 font-medium">
            {error}
          </p>
        )}
        <div className="pt-3 border-t border-[#E5EEF5] flex items-center justify-end gap-2.5">
          <button type="button" onClick={onClose} className="px-4 py-2 border border-[#CBD5E1] text-[#334B68] rounded-lg font-bold hover:bg-[#F4F8FC]">
            Cancel
          </button>
          <button type="submit" disabled={saving} className="px-4 py-2 bg-[#00B5A4] hover:bg-[#008F87] text-white rounded-lg font-bold shadow-2xs disabled:opacity-50">
            {saving ? 'Sending…' : 'Send Invitation'}
          </button>
        </div>
      </form>
    </Modal>
  );
};

const RolesModal: React.FC<{ member: ApiMember; catalogue: ApiRoleCatalogueItem[]; onClose: () => void; onSaved: () => void }> = ({ member, catalogue, onClose, onSaved }) => {
  const [roles, setRoles] = useState<ApiRoleAssignment[]>(member.roles);
  const [add, setAdd] = useState<string>(GRANTABLE[0]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const addRole = () => {
    if (roles.some((r) => r.role === add && r.scopeType === 'tenant')) return;
    setRoles([...roles, { role: add, scopeType: 'tenant', scopeId: null }]);
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await replaceMemberRoles(member.membershipId, roleInputsOf(roles));
      onSaved();
    } catch (e) {
      setError(problemText(e, 'The roles could not be saved.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={`Roles for ${member.displayName}`} onClose={onClose}>
      {roles.length === 0 ? (
        <p className="text-slate-500">No roles. The user will reach nothing until a role is added.</p>
      ) : (
        <ul className="space-y-1.5">
          {roles.map((r, i) => (
            <li key={`${r.role}-${r.scopeType}-${r.scopeId ?? ''}`} className="flex items-center justify-between gap-2 p-2 rounded-lg border border-slate-200">
              <span>
                <span className="font-bold">{roleText(r.role, catalogue)}</span> <span className="text-slate-500">· {scopeText(r)}</span>
              </span>
              <button type="button" className={smallBtn} onClick={() => setRoles(roles.filter((_, j) => j !== i))}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <select aria-label="Role to add" value={add} onChange={(e) => setAdd(e.target.value)} className={inputCls}>
          {GRANTABLE.map((r) => (
            <option key={r} value={r}>
              {roleText(r, catalogue)}
            </option>
          ))}
        </select>
        <button type="button" className={smallBtn} onClick={addRole}>
          Add (whole organisation)
        </button>
      </div>
      {error && (
        <p role="alert" className="p-2 rounded-lg border border-red-200 bg-red-50 text-red-700 font-medium">
          {error}
        </p>
      )}
      <div className="pt-3 border-t border-[#E5EEF5] flex items-center justify-end gap-2.5">
        <button type="button" onClick={onClose} className="px-4 py-2 border border-[#CBD5E1] text-[#334B68] rounded-lg font-bold hover:bg-[#F4F8FC]">
          Cancel
        </button>
        <button type="button" disabled={saving} onClick={() => void save()} className="px-4 py-2 bg-[#00B5A4] hover:bg-[#008F87] text-white rounded-lg font-bold shadow-2xs disabled:opacity-50">
          {saving ? 'Saving…' : 'Save Roles'}
        </button>
      </div>
    </Modal>
  );
};
