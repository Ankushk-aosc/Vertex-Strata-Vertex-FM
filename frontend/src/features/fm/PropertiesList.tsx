import React, { useState } from 'react';
import { DataTable } from '../../components/ui/DataTable';
import { Building2, ChevronRight, FolderTree } from 'lucide-react';
import { Property } from '../../types/fm';

export const PropertiesList: React.FC = () => {
  const [properties] = useState<Property[]>([
    {
      id: 'prop-01',
      code: 'PR-MANLY',
      name: 'The Pacific Heights',
      address: '142 Ocean Parade, Manly NSW 2095',
      region: 'Sydney Northern Beaches',
      client: 'Strata Plan 10492 Owners Corp',
      totalAssets: 42,
      activeWOs: 3,
    },
    {
      id: 'prop-02',
      code: 'PR-ARIA',
      name: 'Aria Victoria Residences',
      address: '88 St Kilda Road, Melbourne VIC 3004',
      region: 'Melbourne Metro',
      client: 'Strata Plan 55421 Owners Corp',
      totalAssets: 86,
      activeWOs: 5,
    },
  ]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Properties & Location Hierarchy (SCR-202/203)
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Multi-site real estate register, building spatial nodes, and plant room hierarchies
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Properties table */}
        <div className="lg:col-span-2">
          <DataTable
            data={properties}
            keyExtractor={(p) => p.id}
            columns={[
              { key: 'code', header: 'Site Code' },
              { key: 'name', header: 'Property Name' },
              { key: 'address', header: 'Address' },
              { key: 'region', header: 'Region' },
              { key: 'totalAssets', header: 'Assets', align: 'center' },
              { key: 'activeWOs', header: 'Active WOs', align: 'center' },
            ]}
          />
        </div>

        {/* Location Tree Structure (SCR-203) */}
        <div className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800 p-5 space-y-3 text-xs shadow-sm">
          <div className="flex items-center gap-2 border-b pb-3 border-slate-100 dark:border-slate-800">
            <FolderTree className="w-4 h-4 text-emerald-600" />
            <h3 className="font-bold text-slate-900 dark:text-slate-100">Location Tree (SCR-203)</h3>
          </div>

          <div className="space-y-2 font-mono">
            <div className="font-bold text-slate-800 dark:text-slate-200">The Pacific Heights</div>
            <div className="pl-4 border-l-2 border-slate-200 dark:border-slate-700 space-y-1">
              <div>├─ North Tower</div>
              <div className="pl-4 space-y-1 text-slate-500">
                <div>├─ Level 1 (Units 101–108)</div>
                <div>├─ Level 2 (Units 201–208)</div>
                <div>└─ Lift Shaft A (AST-LFT-001)</div>
              </div>
              <div>├─ South Tower</div>
              <div>└─ Basement Plant Room B2</div>
              <div className="pl-4 text-slate-500">
                <div>└─ Booster Pump Station 1 (AST-PMP-002)</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
