import React, { useState } from 'react';
import { DataTable } from '../../components/ui/DataTable';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { mockLots } from '../../lib/mockData';
import { Lot } from '../../types/strata';
import { Users, UserPlus, ArrowRight, ShieldCheck, X } from 'lucide-react';

export const StrataRoll: React.FC = () => {
  const [lots, setLots] = useState<Lot[]>(mockLots);
  const [selectedLotForTransfer, setSelectedLotForTransfer] = useState<Lot | null>(null);
  const [newOwnerName, setNewOwnerName] = useState('');
  const [newOwnerEmail, setNewOwnerEmail] = useState('');
  const [newOwnerPhone, setNewOwnerPhone] = useState('');

  const handleTransfer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLotForTransfer) return;

    setLots(
      lots.map((l) =>
        l.id === selectedLotForTransfer.id
          ? {
              ...l,
              ownerName: newOwnerName,
              ownerEmail: newOwnerEmail,
              ownerPhone: newOwnerPhone,
            }
          : l
      )
    );
    setSelectedLotForTransfer(null);
  };

  return (
    <div className="space-y-4 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 font-sans">
            Strata Roll & Ownership Register
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Statutory owners corporation roll, tenancy records, and transfer of ownership notices
          </p>
        </div>
      </div>

      <DataTable
        data={lots}
        keyExtractor={(l) => l.id}
        columns={[
          { key: 'lotNumber', header: 'Lot #', align: 'center' },
          { key: 'unitLabel', header: 'Unit Label' },
          { key: 'entitlement', header: 'Entitlement (UOE)', align: 'right' },
          { key: 'ownerName', header: 'Registered Owner' },
          { key: 'ownerEmail', header: 'Email' },
          { key: 'ownerPhone', header: 'Phone' },
          {
            key: 'actions',
            header: 'Actions',
            align: 'right',
            render: (l) => (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedLotForTransfer(l);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-sky-700 bg-sky-50 dark:bg-sky-950 dark:text-sky-300 rounded-md border border-sky-200 dark:border-sky-800 hover:bg-sky-100 transition"
              >
                <UserPlus className="w-3.5 h-3.5" /> Transfer Ownership
              </button>
            ),
          },
        ]}
      />

      {/* Ownership Transfer Wizard Modal */}
      {selectedLotForTransfer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 animate-in fade-in">
          <div className="bg-white dark:bg-slate-900 rounded-xl shadow-soft-lg border border-slate-200 dark:border-slate-800 w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between border-b pb-3 border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Users className="w-5 h-5 text-sky-600" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Transfer Ownership: Lot {selectedLotForTransfer.lotNumber} ({selectedLotForTransfer.unitLabel})
                </h3>
              </div>
              <button onClick={() => setSelectedLotForTransfer(null)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 bg-slate-50 dark:bg-slate-800 rounded-lg text-xs text-slate-600 dark:text-slate-300">
              Current Registered Proprietor: <strong>{selectedLotForTransfer.ownerName}</strong>
            </div>

            <form onSubmit={handleTransfer} className="space-y-3.5 text-xs">
              <div>
                <label className="block text-slate-500 mb-1">New Owner Full Legal Name *</label>
                <input
                  type="text"
                  required
                  value={newOwnerName}
                  onChange={(e) => setNewOwnerName(e.target.value)}
                  placeholder="e.g. Benjamin & Claire Davies"
                  className="w-full p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 dark:bg-slate-800"
                />
              </div>

              <div>
                <label className="block text-slate-500 mb-1">Email Address *</label>
                <input
                  type="email"
                  required
                  value={newOwnerEmail}
                  onChange={(e) => setNewOwnerEmail(e.target.value)}
                  placeholder="e.g. ben.davies@example.com"
                  className="w-full p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 dark:bg-slate-800"
                />
              </div>

              <div>
                <label className="block text-slate-500 mb-1">Contact Phone *</label>
                <input
                  type="text"
                  required
                  value={newOwnerPhone}
                  onChange={(e) => setNewOwnerPhone(e.target.value)}
                  placeholder="e.g. 0411 222 333"
                  className="w-full p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 dark:bg-slate-800"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setSelectedLotForTransfer(null)}
                  className="px-3.5 py-1.5 rounded-lg text-slate-500 hover:bg-slate-100 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-sky-600 text-white font-semibold hover:bg-sky-700 shadow-soft transition"
                >
                  Save & Update Roll
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
