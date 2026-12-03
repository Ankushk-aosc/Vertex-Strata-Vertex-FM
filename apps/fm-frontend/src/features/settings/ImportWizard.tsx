import React from 'react';
import { Info } from 'lucide-react';

/**
 * Data import. The RBAC catalogue names a platform.import.run permission, but the Vertex API has no import endpoint
 * yet (no upload, dry-run or commit route), so nothing here pretends to import.
 */
export const ImportWizard: React.FC = () => (
  <div className="space-y-4 max-w-4xl mx-auto">
    <div>
      <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 font-sans">Data Import & Migration</h1>
      <p className="text-xs text-slate-500 mt-0.5">Bring properties, assets and contacts across from legacy software</p>
    </div>

    <div role="status" className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800 p-6 flex items-start gap-3 text-xs text-slate-600">
      <Info className="w-5 h-5 text-[#1493B8] shrink-0" />
      <div className="space-y-1">
        <p className="font-bold text-slate-900 dark:text-slate-100">Not available yet</p>
        <p>
          Bulk import is not available yet: the Vertex API does not have an import service. Until it does, add records
          from their own screens (Properties, Asset Register, Suppliers).
        </p>
      </div>
    </div>
  </div>
);
