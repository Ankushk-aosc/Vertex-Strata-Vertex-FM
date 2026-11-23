import React, { useState } from 'react';
import { DataTable } from '../../components/ui/DataTable';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { MoneyText } from '../../components/ui/MoneyText';
import { FilterBar, FilterChip } from '../../components/ui/FilterBar';
import { mockArrearsCases } from '../../lib/mockData';
import { ArrearsCase } from '../../types/strata';
import { formatDate } from '../../lib/utils';
import { Flame, ShieldAlert, PhoneCall, FileText, Check } from 'lucide-react';

export const ArrearsConsole: React.FC = () => {
  const [cases, setCases] = useState<ArrearsCase[]>(mockArrearsCases);
  const [chips, setChips] = useState<FilterChip[]>([
    { id: 'level1', label: 'Level 1: Reminder (1)', active: false },
    { id: 'level2', label: 'Level 2: Warning (1)', active: false },
    { id: 'level3', label: 'Level 3: Formal Demand (1)', active: false },
    { id: 'level4', label: 'Level 4: Legal Referral (1)', active: false },
  ]);

  const toggleChip = (id: string) => {
    setChips(chips.map((c) => (c.id === id ? { ...c, active: !c.active } : c)));
  };

  const handleSendNotice = (selectedIds: string[]) => {
    alert(`Statutory arrears notices dispatched for ${selectedIds.length} accounts.`);
  };

  return (
    <div className="space-y-4 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 font-sans">
            Arrears & Debt Recovery Console
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Automated statutory recovery workflows (NSW SSMA 2015 s85 compliant)
          </p>
        </div>
      </div>

      <FilterBar chips={chips} onToggleChip={toggleChip} searchPlaceholder="Search debtor name, unit, or scheme..." />

      <DataTable
        data={cases}
        keyExtractor={(c) => c.id}
        bulkActions={[
          { label: 'Dispatch Notice', action: handleSendNotice },
          { label: 'Hold Recovery', action: (ids) => alert(`Accounts placed on hold: ${ids.length}`) },
        ]}
        columns={[
          { key: 'schemeName', header: 'Scheme' },
          {
            key: 'unitLabel',
            header: 'Unit / Lot',
            render: (c) => `Lot ${c.lotNumber} (${c.unitLabel})`,
          },
          { key: 'debtorName', header: 'Debtor' },
          {
            key: 'level',
            header: 'Recovery Stage',
            render: (c) => (
              <StatusBadge
                status={`Level ${c.level}`}
                family={c.level >= 3 ? 'error' : 'warning'}
              />
            ),
          },
          {
            key: 'oldestDueDate',
            header: 'Oldest Due',
            render: (c) => formatDate(c.oldestDueDate),
          },
          {
            key: 'balanceCents',
            header: 'Overdue Balance',
            align: 'right',
            render: (c) => <MoneyText cents={c.balanceCents} colored />,
          },
          {
            key: 'status',
            header: 'Status',
            render: (c) => <StatusBadge status={c.status} />,
          },
          { key: 'lastAction', header: 'Last Action' },
        ]}
      />
    </div>
  );
};
