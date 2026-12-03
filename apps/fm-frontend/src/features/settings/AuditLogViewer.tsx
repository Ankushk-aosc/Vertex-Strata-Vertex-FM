import React, { useCallback, useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { Timeline } from '../../components/ui/Timeline';
import { Toast } from '../../components/ui/Toast';
import { problemText } from '../../lib/apiClient';
import { auditCsv, changedFields, fetchAuditEvents, type ApiAuditEvent } from '../../lib/adminApi';
import { useCan } from '../../lib/myPermissions';

/** Tenant audit trail (GET /audit-events, platform.audit.read), newest first, 100 per page. */
export const AuditLogViewer: React.FC = () => {
  const { can, loaded } = useCan();
  const allowed = can('platform.audit.read');
  const [rows, setRows] = useState<ApiAuditEvent[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [action, setAction] = useState('');
  /** The filter actually sent: applied on submit, not on every keystroke. */
  const [applied, setApplied] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const load = useCallback(
    async (more?: string) => {
      setError(null);
      try {
        const page = await fetchAuditEvents({ cursor: more, action: applied || undefined });
        setRows((prev) => (more && prev ? [...prev, ...page.data] : page.data));
        setCursor(page.nextCursor);
      } catch (e) {
        setError(problemText(e, 'The audit trail could not be loaded.'));
      }
    },
    [applied],
  );

  useEffect(() => {
    if (allowed) void load();
  }, [allowed, load]);

  const handleExportCSV = () => {
    if (!rows?.length) return;
    const blob = new Blob([auditCsv(rows)], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `audit_trail_export_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    setToastMessage(`Exported the ${rows.length} loaded audit event${rows.length === 1 ? '' : 's'}.`);
  };

  if (loaded && !allowed) {
    return (
      <div className="bg-white rounded-lg border border-slate-200 p-6 text-xs text-slate-600" role="status">
        You do not have access to the audit trail. It needs the platform.audit.read permission (tenant admin or auditor).
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 font-sans">Security & Compliance Audit Trail</h1>
          <p className="text-xs text-slate-500 mt-0.5">Every recorded change in this organisation, newest first</p>
        </div>

        <div className="flex items-center gap-2">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setApplied(action.trim());
            }}
          >
            <input
              aria-label="Filter by action"
              value={action}
              onChange={(e) => setAction(e.target.value)}
              placeholder="Action, e.g. fm.workorder.created"
              className="px-3 py-1.5 border border-[#CBD5E1] rounded-lg text-xs w-60"
            />
          </form>
          <button
            type="button"
            onClick={handleExportCSV}
            disabled={!rows?.length}
            className="flex items-center gap-1.5 px-3.5 py-1.5 border border-[#CBD5E1] bg-white text-[#102747] hover:bg-[#F4F8FC] rounded-lg text-xs font-bold shadow-2xs transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Download className="w-4 h-4 text-[#00B5A4]" />
            <span>Export Loaded Events (CSV)</span>
          </button>
        </div>
      </div>

      {error && (
        <p role="alert" className="p-2.5 rounded-lg border border-red-200 bg-red-50 text-xs text-red-700 font-medium">
          {error}
        </p>
      )}

      <div className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800 p-6 shadow-sm">
        {!rows && !error && <p className="text-xs text-slate-500">Loading the audit trail…</p>}
        {rows && rows.length === 0 && <p className="text-xs text-slate-500">No audit events match.</p>}
        {rows && rows.length > 0 && (
          <Timeline
            items={rows.map((a) => ({
              id: a.id,
              time: a.occurredAt,
              actor: a.actorEmail ?? (a.actorType === 'user' ? a.actorId ?? 'Unknown user' : a.actorType),
              actorRole: a.actorType,
              action: [a.action, a.entityType ? `(${a.entityType})` : ''].filter(Boolean).join(' '),
              details: changedFields(a.before, a.after) || undefined,
              isSystemOrAI: a.actorType !== 'user',
            }))}
          />
        )}
        {cursor && (
          <button type="button" onClick={() => void load(cursor)} className="mt-4 px-3 py-1.5 border border-[#CBD5E1] rounded-lg text-xs font-bold text-[#102747]">
            Load more
          </button>
        )}
      </div>

      {toastMessage && <Toast message={toastMessage} type="success" onClose={() => setToastMessage(null)} />}
    </div>
  );
};
