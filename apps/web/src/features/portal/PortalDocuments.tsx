import React from 'react';
import { FileText, Download, Folder } from 'lucide-react';

export const PortalDocuments: React.FC = () => {
  const documents = [
    { name: 'Special By-Laws Consolidated (NSW SP10492)', category: 'By-Laws', size: '2.4 MB', date: '2026-03-15' },
    { name: 'Certificate of Strata Insurance Currency (CHU)', category: 'Insurance', size: '1.1 MB', date: '2026-06-30' },
    { name: 'Minutes of Annual General Meeting 2025', category: 'Minutes', size: '840 KB', date: '2025-11-20' },
    { name: '10-Year Capital Works Fund Forecast Study', category: 'Reports', size: '4.8 MB', date: '2024-08-10' },
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
          Scheme Documents & By-Laws
        </h2>
      </div>

      <div className="space-y-2.5">
        {documents.map((doc, idx) => (
          <div
            key={idx}
            className="p-3.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs hover:border-sky-300 transition shadow-sm"
          >
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-sky-50 dark:bg-sky-950/60 flex items-center justify-center text-sky-600">
                <FileText className="w-4 h-4" />
              </div>
              <div>
                <div className="font-semibold text-slate-900 dark:text-slate-100">{doc.name}</div>
                <div className="text-[10px] text-slate-400 mt-0.5">
                  {doc.category} • {doc.size} • {doc.date}
                </div>
              </div>
            </div>

            <button
              onClick={() => alert(`Downloading ${doc.name}`)}
              className="p-2 text-slate-400 hover:text-sky-600"
              title="Download file"
            >
              <Download className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};
