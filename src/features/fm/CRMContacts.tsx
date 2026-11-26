import React, { useState } from 'react';
import { DataTable } from '../../components/ui/DataTable';
import { Plus, UserPlus, X } from 'lucide-react';
import { Toast } from '../../components/ui/Toast';

export const CRMContacts: React.FC = () => {
  const [contacts, setContacts] = useState([
    { id: 'c1', name: 'Alexander Vance', role: 'Committee Chairperson', property: 'The Pacific Heights', email: 'a.vance@example.com', phone: '0412 345 678' },
    { id: 'c2', name: 'David Thorne', role: 'Committee Treasurer', property: 'The Pacific Heights', email: 'thorne_family@example.com', phone: '0434 567 890' },
    { id: 'c3', name: 'Tom Bradley', role: 'Lead Facilities Technician', property: 'Internal Staff', email: 't.bradley@horizonfm.com.au', phone: '0400 999 111' },
  ]);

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
