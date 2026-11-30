import React, { useState } from 'react';
import { DataTable } from '../../components/ui/DataTable';
import { Plus, UserPlus, X, Mail, Phone, Building2, Wrench, Inbox, MessageSquare, FileCheck } from 'lucide-react';
import { Toast } from '../../components/ui/Toast';
import { mockWorkOrders, mockServiceRequests } from '../../lib/mockData';
import { Link } from 'react-router-dom';
import { cn } from '../../lib/utils';

interface CRMContact {
  id: string;
  name: string;
  role: string;
  property: string;
  email: string;
  phone: string;
}

export const CRMContacts: React.FC = () => {
  const [contacts, setContacts] = useState<CRMContact[]>([
    { id: 'c1', name: 'Alexander Vance', role: 'Committee Chairperson', property: 'The Pacific Heights Complex', email: 'a.vance@example.com', phone: '0412 345 678' },
    { id: 'c2', name: 'David Thorne', role: 'Committee Treasurer', property: 'The Pacific Heights Complex', email: 'thorne_family@example.com', phone: '0434 567 890' },
    { id: 'c3', name: 'Tom Bradley', role: 'Lead Facilities Technician', property: 'Harbourview Tower & Commercial Hub', email: 't.bradley@horizonfm.com.au', phone: '0400 999 111' },
  ]);

  const [selectedContact, setSelectedContact] = useState<CRMContact | null>(null);
  const [historyTab, setHistoryTab] = useState<'requests' | 'work_orders' | 'comms' | 'approvals'>('requests');

  const [isAddContactOpen, setIsAddContactOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [form, setForm] = useState({
    name: '',
    role: 'Building Manager',
    property: 'The Pacific Heights Complex',
    email: '',
    phone: '',
  });

  const handleAddContact = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;

    const newContact = {
      id: `c-${Date.now().toString().slice(-4)}`,
      name: form.name.trim(),
      role: form.role,
      property: form.property,
      email: form.email.trim() || 'contact@example.com',
      phone: form.phone.trim() || '0400 000 000',
    };

    setContacts([newContact, ...contacts]);
    setIsAddContactOpen(false);
    setForm({
      name: '',
      role: 'Building Manager',
      property: 'The Pacific Heights Complex',
      email: '',
      phone: '',
    });
    setToastMessage(`Contact "${newContact.name}" added to CRM directory.`);
  };

  return (
    <div className="bg-white rounded-xl border border-[#E5EEF5] p-5 sm:p-6 shadow-[0_1px_3px_rgba(8,41,74,0.03)] space-y-4 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-bold tracking-tight text-[#102747] font-sans">
            FM CRM Contacts & Directory
          </h1>
          <p className="text-xs text-[#71849A] font-medium mt-0.5">
            Key client contacts, building managers, committee liaisons, and technician contacts
          </p>
        </div>

        <button
          onClick={() => setIsAddContactOpen(true)}
          className="flex items-center gap-1.5 px-4 py-2 bg-[#00B5A4] hover:bg-[#008F87] text-white rounded-lg text-xs font-bold shadow-2xs transition cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Add Contact</span>
        </button>
      </div>

      <DataTable
        data={contacts}
        keyExtractor={(c) => c.id}
        onRowClick={(c) => {
          setSelectedContact(c);
          setHistoryTab('requests');
        }}
        columns={[
          {
            key: 'name',
            header: 'Contact Name',
            render: (c) => <span className="font-sans font-bold text-[#102747] text-xs">{c.name}</span>,
          },
          {
            key: 'role',
            header: 'Role',
            render: (c) => <span className="font-sans font-bold text-[#102747] text-xs">{c.role}</span>,
          },
          {
            key: 'property',
            header: 'Scheme / Property',
            render: (c) => <span className="font-sans font-bold text-[#102747] text-xs">{c.property}</span>,
          },
          {
            key: 'email',
            header: 'Email',
            render: (c) => <span className="font-sans font-bold text-[#102747] text-xs hover:underline">{c.email}</span>,
          },
          {
            key: 'phone',
            header: 'Phone',
            render: (c) => <span className="font-sans font-bold text-[#102747] text-xs">{c.phone}</span>,
          },
        ]}
      />

      {/* Add Contact Modal */}
      {isAddContactOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#08294A]/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-[#CBD5E1] overflow-hidden animate-in fade-in zoom-in-95 my-8">
            <div className="px-5 py-4 bg-[#08294A] text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <UserPlus className="w-5 h-5 text-[#00B5A4]" />
                <h3 className="font-bold text-sm">Add New CRM Contact</h3>
              </div>
              <button onClick={() => setIsAddContactOpen(false)} className="text-white/70 hover:text-white p-1">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAddContact} className="p-5 space-y-4 text-xs">
              <div>
                <label className="block text-[11px] font-bold text-[#102747] mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Rachel Adams"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg text-xs font-semibold focus:outline-none focus:border-[#00B5A4]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-[#102747] mb-1">Contact Role</label>
                  <select
                    value={form.role}
                    onChange={(e) => setForm({ ...form, role: e.target.value })}
                    className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg text-xs font-semibold focus:outline-none focus:border-[#00B5A4]"
                  >
                    <option value="Building Manager">Building Manager</option>
                    <option value="Committee Chairperson">Committee Chairperson</option>
                    <option value="Committee Treasurer">Committee Treasurer</option>
                    <option value="Strata Liaison">Strata Liaison</option>
                    <option value="Lead Facilities Technician">Lead Facilities Technician</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#102747] mb-1">Scheme / Property</label>
                  <input
                    type="text"
                    required
                    value={form.property}
                    onChange={(e) => setForm({ ...form, property: e.target.value })}
                    className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg text-xs font-semibold focus:outline-none focus:border-[#00B5A4]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-[#102747] mb-1">Email Address</label>
                  <input
                    type="email"
                    required
                    placeholder="e.g. r.adams@horizon.com"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg text-xs font-semibold focus:outline-none focus:border-[#00B5A4]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#102747] mb-1">Mobile Phone</label>
                  <input
                    type="tel"
                    required
                    placeholder="e.g. 0412 888 999"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg text-xs font-semibold focus:outline-none focus:border-[#00B5A4]"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-[#E5EEF5] flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsAddContactOpen(false)}
                  className="px-4 py-2 border border-[#CBD5E1] text-[#334B68] rounded-lg font-bold hover:bg-[#F4F8FC]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#00B5A4] hover:bg-[#008F87] text-white rounded-lg font-bold shadow-2xs"
                >
                  Save Contact
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Contact 360 History Drawer (FX-08 / SCR-217) */}
      {selectedContact && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex justify-end">
          <div className="w-full max-w-lg bg-white h-full shadow-2xl border-l border-[#E5EEF5] flex flex-col">
            <div className="px-5 py-4 bg-[#08294A] text-white flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold">{selectedContact.name}</h3>
                <p className="text-[11px] text-[#27C6B8] font-medium">{selectedContact.role}</p>
              </div>
              <button
                onClick={() => setSelectedContact(null)}
                aria-label="Close contact history"
                className="p-1 rounded hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 bg-[#F9FBFD] border-b border-[#E5EEF5] space-y-1.5 text-xs">
              <div className="flex items-center gap-2 text-[#102747] font-semibold">
                <Building2 className="w-3.5 h-3.5 text-[#008F87]" /> {selectedContact.property}
              </div>
              <div className="flex items-center gap-4 text-[#71849A]">
                <span className="inline-flex items-center gap-1"><Mail className="w-3.5 h-3.5" /> {selectedContact.email}</span>
                <span className="inline-flex items-center gap-1"><Phone className="w-3.5 h-3.5" /> {selectedContact.phone}</span>
              </div>
            </div>

            <div className="flex border-b border-[#E5EEF5] px-4 pt-2 gap-2 text-xs">
              {[
                { id: 'requests', label: 'Requests', icon: Inbox },
                { id: 'work_orders', label: 'Work Orders', icon: Wrench },
                { id: 'comms', label: 'Comms', icon: MessageSquare },
                { id: 'approvals', label: 'Approvals', icon: FileCheck },
              ].map((t) => (
                <button
                  key={t.id}
                  onClick={() => setHistoryTab(t.id as typeof historyTab)}
                  className={cn(
                    'px-3 py-2 font-bold border-b-2 flex items-center gap-1.5 cursor-pointer',
                    historyTab === t.id ? 'border-[#00B5A4] text-[#008F87]' : 'border-transparent text-[#71849A]'
                  )}
                >
                  <t.icon className="w-3.5 h-3.5" />
                  <span>{t.label}</span>
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-2.5 text-xs">
              {historyTab === 'requests' &&
                mockServiceRequests.slice(0, 3).map((sr) => (
                  <div key={sr.id} className="p-3 rounded-lg border border-[#E5EEF5] space-y-1">
                    <div className="flex justify-between font-bold text-[#102747]">
                      <span>{sr.number}</span>
                      <span className="text-[10px] uppercase text-[#008F87]">{sr.status}</span>
                    </div>
                    <p className="text-[#4A6585]">{sr.description}</p>
                  </div>
                ))}

              {historyTab === 'work_orders' &&
                mockWorkOrders.slice(0, 4).map((wo) => (
                  <Link
                    key={wo.id}
                    to={`/app/fm/work-orders/${wo.id}`}
                    className="block p-3 rounded-lg border border-[#E5EEF5] hover:border-[#00B5A4] space-y-1"
                  >
                    <div className="flex justify-between font-bold text-[#102747]">
                      <span>{wo.number}</span>
                      <span className="text-[10px] uppercase text-[#1493B8]">{wo.status}</span>
                    </div>
                    <p className="text-[#4A6585]">{wo.description}</p>
                  </Link>
                ))}

              {historyTab === 'comms' && (
                <div className="space-y-2">
                  <div className="p-3 rounded-lg border border-[#E5EEF5]">
                    <div className="font-bold text-[#102747]">Email Sent — Scheduled Chiller Maintenance Notice</div>
                    <p className="text-[#71849A] mt-0.5">Delivered 2 days ago via Vertex Comms</p>
                  </div>
                  <div className="p-3 rounded-lg border border-[#E5EEF5]">
                    <div className="font-bold text-[#102747]">SMS Alert — Technician Dispatched</div>
                    <p className="text-[#71849A] mt-0.5">Delivered 5 days ago</p>
                  </div>
                </div>
              )}

              {historyTab === 'approvals' && (
                <div className="p-3 rounded-lg border border-[#E5EEF5]">
                  <div className="font-bold text-[#102747]">NTE Variation #APR-2026-014 ($4,850.00)</div>
                  <p className="text-[#71849A] mt-0.5">Status: Pending Client Sign-off</p>
                </div>
              )}
            </div>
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
