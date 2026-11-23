import React, { useState } from 'react';
import { DataTable } from '../../components/ui/DataTable';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { MoneyText } from '../../components/ui/MoneyText';
import { mockAssets } from '../../lib/mockData';
import { Asset } from '../../types/fm';
import { QrCode, Plus, Building2 } from 'lucide-react';

export const AssetRegister: React.FC = () => {
  const [assets, setAssets] = useState<Asset[]>(mockAssets);

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 font-sans">
            Asset Register
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Asset 360° lifecycle register, warranty tracking, condition ratings, and QR tags
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => alert('Printing QR code asset labels')}
            className="flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded text-xs font-semibold"
          >
            <QrCode className="w-4 h-4 text-sky-600" />
            <span>Print QR Labels</span>
          </button>
          <button
            onClick={() => alert('New Asset form')}
            className="flex items-center gap-1.5 px-3.5 py-1.5 bg-sky-600 text-white rounded text-xs font-semibold hover:bg-sky-700 shadow-sm"
          >
            <Plus className="w-4 h-4" />
            <span>Add Asset</span>
          </button>
        </div>
      </div>

      <DataTable
        data={assets}
        keyExtractor={(a) => a.id}
        columns={[
          { key: 'code', header: 'Asset Code' },
          { key: 'name', header: 'Asset Name' },
          { key: 'type', header: 'Type' },
          { key: 'locationName', header: 'Location' },
          { key: 'condition', header: 'Condition' },
          {
            key: 'replacementCostCents',
            header: 'Replacement Cost',
            align: 'right',
            render: (a) => <MoneyText cents={a.replacementCostCents} />,
          },
          {
            key: 'status',
            header: 'Status',
            render: (a) => <StatusBadge status={a.status} />,
          },
        ]}
      />
    </div>
  );
};
