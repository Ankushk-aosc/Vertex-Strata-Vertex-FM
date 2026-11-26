import React, { useState } from 'react';
import { DataTable } from '../../components/ui/DataTable';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { Plus, Users, Shield, X, UserPlus } from 'lucide-react';
import { Toast } from '../../components/ui/Toast';

export const UsersAndRoles: React.FC = () => {
  const [users, setUsers] = useState([
    { id: 'u1', name: 'Sarah Jenkins', email: 's.jenkins@horizonstrata.com.au', role: 'Strata Manager', scope: 'All NSW Schemes', status: 'active' },
    { id: 'u2', name: 'Michael Chang', email: 'm.chang@horizonstrata.com.au', role: 'Strata Accountant', scope: 'All Portfolios', status: 'active' },
    { id: 'u3', name: 'Tom Bradley', email: 't.bradley@horizonfm.com.au', role: 'Lead Technician', scope: 'FM Operations', status: 'active' },
  ]);

  const [isInviteModalOpen, setIsInviteModalOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [inviteForm, setInviteForm] = useState({
    name: '',
    email: '',
    role: 'Strata Manager',
    scope: 'All Portfolios',
  });

  const handleInviteUser = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteForm.name.trim() || !inviteForm.email.trim()) return;

    const newUser = {
      id: `u-${Date.now().toString().slice(-4)}`,
      name: inviteForm.name.trim(),
      email: inviteForm.email.trim(),
      role: inviteForm.role,
      scope: inviteForm.scope,
      status: 'active',
    };

    setUsers([...users, newUser]);
    setIsInviteModalOpen(false);
    setInviteForm({
      name: '',
      email: '',
      role: 'Strata Manager',
      scope: 'All Portfolios',
    });
    setToastMessage(`Staff invitation sent to ${newUser.email} with role "${newUser.role}".`);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 font-sans">
            Users & Roles Access Control
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Role-based access permissions, tenant membership, and granular security scopes
          </p>
        </div>

        <button
          onClick={() => setIsInviteModalOpen(true)}
          className="flex items-center gap-1.5 px-3.5 py-1.5 bg-[#00B5A4] hover:bg-[#008F87] text-white rounded-lg text-xs font-bold shadow-2xs transition cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Invite Staff User</span>
        </button>
      </div>

      <DataTable
        data={users}
        keyExtractor={(u) => u.id}
        columns={[
          { key: 'name', header: 'User Name' },
          { key: 'email', header: 'Email Address' },
          { key: 'role', header: 'Assigned Role' },
          { key: 'scope', header: 'Security Scope' },
          {
            key: 'status',
            header: 'Status',
            render: (u) => <StatusBadge status={u.status} />,
          },
        ]}
      />

      {/* Invite Staff User Modal */}
      {isInviteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#08294A]/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-[#CBD5E1] overflow-hidden animate-in fade-in zoom-in-95 my-8">
            <div className="px-5 py-4 bg-[#08294A] text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <UserPlus className="w-5 h-5 text-[#00B5A4]" />
                <h3 className="font-bold text-sm">Invite Staff User</h3>
              </div>
              <button onClick={() => setIsInviteModalOpen(false)} className="text-white/70 hover:text-white p-1">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleInviteUser} className="p-5 space-y-4 text-xs">
              <div>
                <label className="block text-[11px] font-bold text-[#102747] mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Priya Sharma"
                  value={inviteForm.name}
                  onChange={(e) => setInviteForm({ ...inviteForm, name: e.target.value })}
                  className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg text-xs font-semibold focus:outline-none focus:border-[#00B5A4]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#102747] mb-1">Corporate Email Address</label>
                <input
                  type="email"
                  required
                  placeholder="e.g. p.sharma@horizonstrata.com.au"
                  value={inviteForm.email}
                  onChange={(e) => setInviteForm({ ...inviteForm, email: e.target.value })}
                  className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg text-xs font-semibold focus:outline-none focus:border-[#00B5A4]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-[#102747] mb-1">Assigned Role</label>
                  <select
                    value={inviteForm.role}
                    onChange={(e) => setInviteForm({ ...inviteForm, role: e.target.value })}
                    className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg text-xs font-semibold focus:outline-none focus:border-[#00B5A4]"
                  >
                    <option value="Strata Manager">Strata Manager</option>
                    <option value="Strata Accountant">Strata Accountant</option>
                    <option value="Lead Technician">Lead Technician</option>
                    <option value="Facilities Lead">Facilities Lead</option>
                    <option value="Statutory Auditor">Statutory Auditor</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#102747] mb-1">Security Scope</label>
                  <select
                    value={inviteForm.scope}
                    onChange={(e) => setInviteForm({ ...inviteForm, scope: e.target.value })}
                    className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg text-xs font-semibold focus:outline-none focus:border-[#00B5A4]"
                  >
                    <option value="All Portfolios">All Portfolios</option>
                    <option value="All NSW Schemes">All NSW Schemes</option>
                    <option value="QLD CTS Schemes">QLD CTS Schemes</option>
                    <option value="FM Operations">FM Operations</option>
                    <option value="Read-Only Auditor">Read-Only Auditor</option>
                  </select>
                </div>
              </div>

              <div className="pt-3 border-t border-[#E5EEF5] flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsInviteModalOpen(false)}
                  className="px-4 py-2 border border-[#CBD5E1] text-[#334B68] rounded-lg font-bold hover:bg-[#F4F8FC]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#00B5A4] hover:bg-[#008F87] text-white rounded-lg font-bold shadow-2xs"
                >
                  Send Staff Invitation
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {toastMessage && (
        <Toast
          message={toastMessage}
          type="success"
          onClose={() => setToastMessage(null)}
        />
      )}
    </div>
  );
};
