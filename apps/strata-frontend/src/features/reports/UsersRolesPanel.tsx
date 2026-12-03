import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { Modal } from '../finance/StrataFinanceActions';
import { useCan } from '../../services/api/myPermissions';
import { apiErrorMessage, apiGet, apiWriteErrorMessage } from '../../services/api/vertexApi';
import {
  GRANTABLE_ROLES,
  createInvite,
  fetchInvites,
  fetchMembers,
  fetchRoleCatalogue,
  replaceMemberRoles,
  roleText,
  setMemberActive,
  withTenantRoles,
  type Invite,
  type Member,
} from '../../services/api/adminApi';
import { Alert, Empty, NoAccess, adminCls, dateTime } from './adminUi';

const { input, labelCls, primary, secondary, small, th, td } = adminCls;

/** fm_client must be scoped to a client or property, so it cannot be granted tenant-wide here (the API refuses it). */
const TENANT_WIDE_ROLES = GRANTABLE_ROLES.filter((r) => r !== 'fm_client');

const RoleChecks: React.FC<{ value: string[]; onChange: (v: string[]) => void; labels: Record<string, string> }> = ({ value, onChange, labels }) => (
  <div className="grid grid-cols-2 gap-1.5">
    {TENANT_WIDE_ROLES.map((r) => (
      <label key={r} className="flex items-center gap-2 text-xs text-[#334B68]">
        <input type="checkbox" checked={value.includes(r)} onChange={(e) => onChange(e.target.checked ? [...value, r] : value.filter((x) => x !== r))} />
        {labels[r] ?? r}
      </label>
    ))}
  </div>
);

const InviteModal: React.FC<{ labels: Record<string, string>; onClose: () => void; onDone: () => void }> = ({ labels, onClose, onDone }) => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [roles, setRoles] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await createInvite({ name, email, roles });
      onDone();
    } catch (err) {
      setError(apiWriteErrorMessage(err, 'The invite could not be sent.'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title="Invite User" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <div>
          <label className={labelCls} htmlFor="inv-name">
            Full name
          </label>
          <input id="inv-name" className={input} value={name} onChange={(e) => setName(e.target.value)} required maxLength={200} />
        </div>
        <div>
          <label className={labelCls} htmlFor="inv-email">
            Email
          </label>
          <input id="inv-email" type="email" className={input} value={email} onChange={(e) => setEmail(e.target.value)} required />
        </div>
        <div>
          <span className={labelCls}>Roles (organisation-wide)</span>
          <RoleChecks value={roles} onChange={setRoles} labels={labels} />
        </div>
        <p className="text-[11px] text-[#71849A]">The user receives a sign-up link by email. It expires after 24 hours.</p>
        <Alert text={error} />
        <div className="flex justify-end gap-2">
          <button type="button" className={secondary} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={primary} disabled={busy || !name.trim() || !email.trim() || roles.length === 0}>
            {busy ? 'Sending…' : 'Send Invite'}
          </button>
        </div>
      </form>
    </Modal>
  );
};

const RolesModal: React.FC<{ member: Member; labels: Record<string, string>; onClose: () => void; onDone: () => void }> = ({ member, labels, onClose, onDone }) => {
  const [roles, setRoles] = useState(member.roles.filter((r) => r.scopeType === 'tenant').map((r) => r.role));
  const scoped = member.roles.filter((r) => r.scopeType !== 'tenant');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await replaceMemberRoles(member.membershipId, withTenantRoles(member.roles, roles));
      onDone();
    } catch (err) {
      setError(apiWriteErrorMessage(err, 'The roles could not be saved.'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title={`Roles of ${member.displayName}`} onClose={onClose}>
      <span className={labelCls}>Organisation-wide roles</span>
      <RoleChecks value={roles} onChange={setRoles} labels={labels} />
      {scoped.length ? (
        <div>
          <span className={labelCls}>Scoped roles (kept as they are)</span>
          <ul className="list-disc pl-5 text-xs text-[#334B68]">
            {scoped.map((r, i) => (
              <li key={i}>{roleText(r, labels)}</li>
            ))}
          </ul>
        </div>
      ) : null}
      <Alert text={error} />
      <div className="flex justify-end gap-2">
        <button type="button" className={secondary} onClick={onClose}>
          Cancel
        </button>
        <button type="button" className={primary} disabled={busy} onClick={save}>
          {busy ? 'Saving…' : 'Save Roles'}
        </button>
      </div>
    </Modal>
  );
};

/**
 * Users & Roles (SEC-19): members of this organisation from GET /identity/members, pending invites, and the actions
 * the API offers: invite, replace roles, deactivate and reactivate. All need platform.user.manage. Nobody changes
 * their own roles or status (the API refuses it), so those buttons are not shown on the signed-in user's row.
 */
export const UsersRolesPanel: React.FC = () => {
  const { can, loaded } = useCan();
  const allowed = can('platform.user.manage');
  const [status, setStatus] = useState<'all' | 'active' | 'deactivated'>('all');
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [members, setMembers] = useState<Member[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [invites, setInvites] = useState<Invite[] | null>(null);
  const [labels, setLabels] = useState<Record<string, string>>({});
  const [myMembershipId, setMyMembershipId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [inviting, setInviting] = useState(false);
  const [editing, setEditing] = useState<Member | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!allowed) return;
    fetchRoleCatalogue()
      .then((r) => setLabels(Object.fromEntries(r.map((x) => [x.role, x.label]))))
      .catch(() => setLabels({})); // labels are cosmetic: fall back to the role keys
    apiGet<{ membershipId?: string }>('/me')
      .then((me) => setMyMembershipId(me.membershipId ?? null))
      .catch(() => setMyMembershipId(null));
  }, [allowed]);

  useEffect(() => {
    if (!allowed) return;
    let active = true;
    setMembers(null);
    setError(null);
    fetchMembers({ q: query, status: status === 'all' ? undefined : status })
      .then((p) => {
        if (!active) return;
        setMembers(p.data);
        setCursor(p.hasMore ? p.nextCursor : null);
      })
      .catch((e) => active && setError(apiErrorMessage(e, 'The users could not be loaded.')));
    fetchInvites()
      .then((i) => active && setInvites(i))
      .catch((e) => active && setError(apiErrorMessage(e, 'The invites could not be loaded.')));
    return () => {
      active = false;
    };
  }, [allowed, query, status, tick]);

  const pendingInvites = useMemo(() => (invites ?? []).filter((i) => !i.acceptedAt), [invites]);

  if (!loaded) return <p className="p-4 text-xs text-[#71849A]">Loading…</p>;
  if (!allowed) return <NoAccess />;

  const more = async () => {
    if (!cursor) return;
    try {
      const p = await fetchMembers({ q: query, status: status === 'all' ? undefined : status, cursor });
      setMembers((m) => [...(m ?? []), ...p.data]);
      setCursor(p.hasMore ? p.nextCursor : null);
    } catch (e) {
      setError(apiErrorMessage(e, 'More users could not be loaded.'));
    }
  };

  const toggle = async (m: Member) => {
    const activate = m.status !== 'active';
    if (!activate && !window.confirm(`Deactivate ${m.displayName}? They are signed out and can no longer use this organisation.`)) return;
    setBusyId(m.membershipId);
    setActionError(null);
    try {
      await setMemberActive(m.membershipId, activate);
      setTick((t) => t + 1);
    } catch (e) {
      setActionError(apiWriteErrorMessage(e, 'The change could not be saved.'));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4 pt-3">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div className="flex items-center gap-1.5">
          {(['all', 'active', 'deactivated'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatus(s)}
              className={`px-3 py-1 rounded-lg text-xs font-semibold capitalize ${status === s ? 'bg-[#E6F8F6] text-[#008F87] border border-[#00B5A4]/40 font-bold' : 'text-[#71849A] hover:bg-[#F4F8FC]'}`}
            >
              {s === 'all' ? 'All users' : s}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <form
            className="relative w-full md:w-72"
            onSubmit={(e) => {
              e.preventDefault();
              setQuery(q);
            }}
          >
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input aria-label="Search users" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name or email, then Enter" className="w-full bg-[#F4F8FC] border border-[#D5E5F2] rounded-lg pl-9 pr-3 py-1.5 text-xs" />
          </form>
          <button type="button" className={primary} onClick={() => setInviting(true)}>
            <Plus className="w-4 h-4" /> Invite User
          </button>
        </div>
      </div>

      <Alert text={error} />
      <Alert text={actionError} />

      {members === null && !error ? <p className="text-xs text-[#71849A]">Loading users…</p> : null}
      {members && members.length === 0 ? <Empty text={query ? 'No users match this search.' : 'No users in this view.'} /> : null}
      {members && members.length > 0 ? (
        <div className="overflow-x-auto border border-[#E5EEF5] rounded-xl">
          <table className="w-full border-collapse">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-[#E5EEF5]">
                <th className={th}>User</th>
                <th className={th}>Email</th>
                <th className={th}>Roles</th>
                <th className={th}>Last sign-in</th>
                <th className={th}>Status</th>
                <th className={th}>Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0F5FA]">
              {members.map((m) => {
                const self = m.membershipId === myMembershipId;
                return (
                  <tr key={m.membershipId}>
                    <td className={`${td} font-bold text-[#102747]`}>
                      {m.displayName}
                      {self ? <span className="ml-1 text-[10px] text-[#71849A]">(you)</span> : null}
                    </td>
                    <td className={td}>{m.email ?? '-'}</td>
                    <td className={`${td} whitespace-normal`}>{m.roles.length ? m.roles.map((r) => roleText(r, labels)).join(', ') : <span className="text-slate-400">No roles</span>}</td>
                    <td className={td}>{dateTime(m.lastLoginAt)}</td>
                    <td className={td}>
                      <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${m.status === 'active' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-slate-100 text-slate-600 border-slate-200'}`}>{m.status}</span>
                    </td>
                    <td className={td}>
                      {self || myMembershipId === null ? null : (
                        <div className="flex gap-1.5">
                          <button type="button" className={small} onClick={() => setEditing(m)} disabled={busyId !== null}>
                            Edit roles
                          </button>
                          <button type="button" className={small} onClick={() => toggle(m)} disabled={busyId !== null}>
                            {busyId === m.membershipId ? 'Saving…' : m.status === 'active' ? 'Deactivate' : 'Reactivate'}
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
      {cursor ? (
        <button type="button" className={secondary} onClick={more}>
          Load more
        </button>
      ) : null}

      <div>
        <h3 className="text-sm font-bold text-[#102747] mb-2">Pending invites</h3>
        {invites === null && !error ? <p className="text-xs text-[#71849A]">Loading invites…</p> : null}
        {invites && pendingInvites.length === 0 ? <Empty text="No pending invites." /> : null}
        {pendingInvites.length > 0 ? (
          <div className="overflow-x-auto border border-[#E5EEF5] rounded-xl">
            <table className="w-full border-collapse">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E5EEF5]">
                  <th className={th}>Name</th>
                  <th className={th}>Email</th>
                  <th className={th}>Sent</th>
                  <th className={th}>Expires</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F5FA]">
                {pendingInvites.map((i) => (
                  <tr key={i.id}>
                    <td className={`${td} font-bold text-[#102747]`}>{i.name}</td>
                    <td className={td}>{i.email}</td>
                    <td className={td}>{dateTime(i.createdAt)}</td>
                    <td className={td}>{new Date(i.expiresAt) < new Date() ? <span className="text-red-600 font-bold">Expired</span> : dateTime(i.expiresAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>

      {inviting ? (
        <InviteModal
          labels={labels}
          onClose={() => setInviting(false)}
          onDone={() => {
            setInviting(false);
            setTick((t) => t + 1);
          }}
        />
      ) : null}
      {editing ? (
        <RolesModal
          member={editing}
          labels={labels}
          onClose={() => setEditing(null)}
          onDone={() => {
            setEditing(null);
            setTick((t) => t + 1);
          }}
        />
      ) : null}
    </div>
  );
};
