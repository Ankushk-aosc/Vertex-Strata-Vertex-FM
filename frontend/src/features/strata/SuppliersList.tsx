import React, { useState } from 'react';
import { DataTable } from '../../components/ui/DataTable';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { mockSuppliers } from '../../lib/mockData';
import { Supplier } from '../../types/common';
import { Shield, ShieldAlert, ShieldCheck, Plus, Phone, Mail } from 'lucide-react';

export const SuppliersList: React.FC = () => {
  const [suppliers, setSuppliers] = useState<Supplier[]>(mockSuppliers);

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Suppliers & Contractor Compliance (SCR-113 & SCR-214)
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Verified trades register, Public Liability insurance checks, and ABN validation
          </p>
        </div>

        <button
          onClick={() => alert('New supplier registered')}
          className="flex items-center gap-1.5 px-3.5 py-1.5 bg-sky-600 hover:bg-sky-700 text-white rounded-md text-xs font-semibold shadow-sm transition"
        >
          <Plus className="w-4 h-4" />
          <span>Add Supplier</span>
        </button>
      </div>

      <DataTable
        data={suppliers}
        keyExtractor={(s) => s.id}
        columns={[
          {
            key: 'name',
            header: 'Supplier Name',
            render: (s) => (
              <div>
                <div className="font-semibold text-slate-900 dark:text-slate-100">{s.name}</div>
                <div className="text-[11px] text-slate-400 font-mono">ABN: {s.taxId}</div>
              </div>
            ),
          },
          {
            key: 'trades',
            header: 'Trades',
            render: (s) => (
              <div className="flex flex-wrap gap-1">
                {s.trades.map((t, idx) => (
                  <span key={idx} className="px-1.5 py-0.5 rounded text-[10px] bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                    {t}
                  </span>
                ))}
              </div>
            ),
          },
          {
            key: 'complianceStatus',
            header: 'Compliance Status',
            render: (s) => (
              <StatusBadge
                status={s.complianceStatus}
                family={
                  s.complianceStatus === 'compliant'
                    ? 'done'
                    : s.complianceStatus === 'warning'
                    ? 'warning'
                    : 'error'
                }
              />
            ),
          },
          { key: 'expiringNext', header: 'Cover Expiry Next' },
          { key: 'openWOsCount', header: 'Active WOs', align: 'center' },
          {
            key: 'contact',
            header: 'Contact',
            render: (s) => (
              <div className="text-[11px] space-y-0.5">
                <div className="flex items-center gap-1 text-slate-600 dark:text-slate-300">
                  <Mail className="w-3 h-3 text-slate-400" />
                  <span>{s.email}</span>
                </div>
                <div className="flex items-center gap-1 text-slate-600 dark:text-slate-300">
                  <Phone className="w-3 h-3 text-slate-400" />
                  <span>{s.phone}</span>
                </div>
              </div>
            ),
          },
        ]}
      />
    </div>
  );
};
