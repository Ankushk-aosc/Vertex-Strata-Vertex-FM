import React, { useState } from 'react';
import { Timeline } from '../../components/ui/Timeline';
import { mockAuditEvents } from '../../lib/mockData';
import { Download } from 'lucide-react';
import { Toast } from '../../components/ui/Toast';

export const AuditLogViewer: React.FC = () => {
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const handleExportCSV = () => {
    const headers = ['Event ID', 'Timestamp', 'Actor', 'Role', 'Action', 'Details'];
    const rows = mockAuditEvents.map((e) => [
      `"${e.id}"`,
      `"${e.time}"`,
      `"${e.actor}"`,
      `"${e.actorRole}"`,
      `"${(e.action || '').replace(/"/g, '""')}"`,
      `"${(e.changes || '').replace(/"/g, '""')}"`,
    ]);
    const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `audit_trail_export_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    setToastMessage('Audit trail successfully exported as audit_trail_export.csv.');
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 font-sans">
            Security & Compliance Audit Trail
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Immutable audit trail of all transactions, dispatch decisions, and reconciliation locks
          </p>
        </div>

        <button
          onClick={handleExportCSV}
          className="flex items-center gap-1.5 px-3.5 py-1.5 border border-[#CBD5E1] bg-white text-[#102747] hover:bg-[#F4F8FC] rounded-lg text-xs font-bold shadow-2xs transition cursor-pointer"
        >
          <Download className="w-4 h-4 text-[#00B5A4]" />
          <span>Export Audit Trail (CSV)</span>
        </button>
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800 p-6 shadow-sm">
        <Timeline
          items={mockAuditEvents.map((a) => ({
            id: a.id,
            time: a.time,
            actor: a.actor,
            actorRole: a.actorRole,
            action: a.action,
            details: a.changes,
            isSystemOrAI: a.actorRole === 'system',
          }))}
        />
      </div>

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
