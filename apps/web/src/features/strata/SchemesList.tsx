import React, { useState } from 'react';
import { DataTable } from '../../components/ui/DataTable';
import { FilterBar, FilterChip } from '../../components/ui/FilterBar';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { MoneyText } from '../../components/ui/MoneyText';
import { mockSchemes } from '../../lib/mockData';
import { Scheme } from '../../types/strata';
import { Plus, Building2, MapPin, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

export const SchemesList: React.FC = () => {
  const navigate = useNavigate();
  const [schemes, setSchemes] = useState<Scheme[]>(mockSchemes);
  const [chips, setChips] = useState<FilterChip[]>([
    { id: 'nsw', label: 'NSW (2)', active: false },
    { id: 'vic', label: 'VIC (1)', active: false },
    { id: 'qld', label: 'QLD (1)', active: false },
    { id: 'arrears', label: 'Overdue Arrears', active: false },
  ]);
  const [showCreateModal, setShowCreateModal] = useState(false);

  const [formData, setFormData] = useState({
    name: '',
    registrationNo: '',
    jurisdiction: 'NSW',
    address: '',
    lotsCount: 20,
    manager: 'Sarah Jenkins',
    levyFrequency: 'quarterly',
  });

  const toggleChip = (id: string) => {
    setChips(chips.map((c) => (c.id === id ? { ...c, active: !c.active } : c)));
  };

  const handleCreateScheme = (e: React.FormEvent) => {
    e.preventDefault();
    const newScheme: Scheme = {
      id: `sp-${Date.now().toString().slice(-5)}`,
      name: formData.name,
      registrationNo: formData.registrationNo,
      jurisdiction: formData.jurisdiction as any,
      address: formData.address,
      lotsCount: Number(formData.lotsCount),
      manager: formData.manager,
      status: 'active',
      arrearsTotalCents: 0,
      trustCashCents: 1000000,
      capitalWorksCashCents: 500000,
      adminCashCents: 500000,
      investmentsCents: 0,
      fyStartMonth: 7,
      levyFrequency: formData.levyFrequency as any,
      firstDueDate: '2026-07-01',
      gstRegistered: true,
    };
    setSchemes([newScheme, ...schemes]);
    setShowCreateModal(false);
  };

  return (
    <div className="space-y-4 max-w-7xl mx-auto">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 font-sans">
            Schemes & Buildings
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Registered strata plans, building structures, trust accounts, and rolls
          </p>
        </div>

        <button
          onClick={() => setShowCreateModal(true)}
          className="flex items-center gap-1.5 px-3.5 py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-lg text-xs font-semibold shadow-soft transition"
        >
          <Plus className="w-4 h-4" />
          <span>Register New Scheme</span>
        </button>
      </div>

      <FilterBar chips={chips} onToggleChip={toggleChip} searchPlaceholder="Search schemes by name, SP number, or street address..." />

      <DataTable
        data={schemes}
        keyExtractor={(s) => s.id}
        onRowClick={(s) => navigate(`/app/strata/schemes/${s.id}`)}
        bulkActions={[
          {
            label: 'Assign Portfolio Manager',
            action: (ids) => alert(`Reassign ${ids.length} schemes to portfolio manager`),
          },
        ]}
        columns={[
          {
            key: 'name',
            header: 'Scheme Name',
            render: (s) => (
              <div>
                <div className="font-semibold text-slate-900 dark:text-slate-100">{s.name}</div>
                <div className="text-[11px] text-slate-400 flex items-center gap-1 mt-0.5">
                  <MapPin className="w-3 h-3 text-slate-400" />
                  <span>{s.address}</span>
                </div>
              </div>
            ),
          },
          {
            key: 'registrationNo',
            header: 'Strata Plan',
            render: (s) => <span className="font-mono font-medium text-slate-800 dark:text-slate-200">{s.registrationNo}</span>,
          },
          { key: 'jurisdiction', header: 'State' },
          { key: 'lotsCount', header: 'Lots', align: 'center' },
          { key: 'manager', header: 'Manager' },
          {
            key: 'trustCashCents',
            header: 'Trust Cash',
            align: 'right',
            render: (s) => <MoneyText cents={s.trustCashCents} />,
          },
          {
            key: 'arrearsTotalCents',
            header: 'Overdue Arrears',
            align: 'right',
            render: (s) => <MoneyText cents={s.arrearsTotalCents} colored />,
          },
          {
            key: 'status',
            header: 'Status',
            render: (s) => <StatusBadge status={s.status} />,
          },
        ]}
      />

      {/* Register Scheme Modal Wizard */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 animate-in fade-in">
          <div className="bg-white dark:bg-slate-900 rounded-xl shadow-soft-lg border border-slate-200 dark:border-slate-800 w-full max-w-lg p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Building2 className="w-5 h-5 text-sky-600" />
                <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100">
                  Register New Strata Scheme
                </h3>
              </div>
              <button onClick={() => setShowCreateModal(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateScheme} className="space-y-3.5 text-xs">
              <div>
                <label className="block text-slate-700 dark:text-slate-300 font-medium mb-1">
                  Scheme Name *
                </label>
                <input
                  type="text"
                  required
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder="e.g. Bellevue Grand Residences"
                  className="w-full p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 dark:bg-slate-800"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 font-medium mb-1">
                    Registration Number (SP / OC) *
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.registrationNo}
                    onChange={(e) => setFormData({ ...formData, registrationNo: e.target.value })}
                    placeholder="e.g. SP77890"
                    className="w-full p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 dark:bg-slate-800 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 font-medium mb-1">
                    State / Jurisdiction *
                  </label>
                  <select
                    value={formData.jurisdiction}
                    onChange={(e) => setFormData({ ...formData, jurisdiction: e.target.value })}
                    className="w-full p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="NSW">NSW</option>
                    <option value="VIC">VIC</option>
                    <option value="QLD">QLD</option>
                    <option value="WA">WA</option>
                    <option value="SA">SA</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-slate-700 dark:text-slate-300 font-medium mb-1">
                  Street Address *
                </label>
                <input
                  type="text"
                  required
                  value={formData.address}
                  onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                  placeholder="Full street address, Suburb, Postcode"
                  className="w-full p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 dark:bg-slate-800"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 font-medium mb-1">
                    Total Lots Count
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={formData.lotsCount}
                    onChange={(e) => setFormData({ ...formData, lotsCount: parseInt(e.target.value) })}
                    className="w-full p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 font-medium mb-1">
                    Levy Billing Frequency
                  </label>
                  <select
                    value={formData.levyFrequency}
                    onChange={(e) => setFormData({ ...formData, levyFrequency: e.target.value })}
                    className="w-full p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="quarterly">Quarterly</option>
                    <option value="monthly">Monthly</option>
                    <option value="bi-annual">Bi-Annual</option>
                    <option value="annual">Annual</option>
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-3.5 py-2 rounded-lg text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-sky-600 text-white font-semibold hover:bg-sky-700 shadow-soft transition"
                >
                  Create Scheme
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
