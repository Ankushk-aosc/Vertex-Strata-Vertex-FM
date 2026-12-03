import React, { useEffect, useState } from 'react';
import { KPITile } from '../../components/ui/KPITile';
import { problemText } from '../../lib/apiClient';
import { fetchAiUsage, usdText, type ApiAiUsageMonth } from '../../lib/adminApi';
import { monthLabel } from '../../lib/fmDashboardApi';
import { useCan } from '../../lib/myPermissions';

const num = (n: number) => new Intl.NumberFormat('en-AU').format(n);

/**
 * AI usage (GET /ai/usage, ai.settings.manage): tokens and cost per month, last 12 months. The API has no endpoint for
 * budgets or feature switches yet, so this screen shows usage only and says so.
 */
export const AISettings: React.FC = () => {
  const { can, loaded } = useCan();
  const allowed = can('ai.settings.manage');
  const [rows, setRows] = useState<ApiAiUsageMonth[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!allowed) return;
    let active = true;
    fetchAiUsage()
      .then((r) => active && setRows(r))
      .catch((e) => active && setError(problemText(e, 'AI usage could not be loaded.')));
    return () => {
      active = false;
    };
  }, [allowed]);

  if (loaded && !allowed) {
    return (
      <div className="bg-white rounded-lg border border-slate-200 p-6 text-xs text-slate-600" role="status">
        You do not have access to AI settings. They need the ai.settings.manage permission.
      </div>
    );
  }

  const latest = rows?.[0];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 font-sans">AI Copilot Usage</h1>
        <p className="text-xs text-slate-500 mt-0.5">Tokens and model cost recorded by the AI gateway, per month</p>
      </div>

      {error && (
        <p role="alert" className="p-2.5 rounded-lg border border-red-200 bg-red-50 text-xs text-red-700 font-medium">
          {error}
        </p>
      )}
      {!rows && !error && <p className="text-xs text-slate-500">Loading AI usage…</p>}

      {rows && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
            <KPITile title={latest ? `Cost (${monthLabel(latest.month.slice(0, 7), true)})` : 'Cost this month'} value={latest ? usdText(latest.costMicroUsd) : usdText(0)} subtitle="Model cost in US dollars" />
            <KPITile title="Input tokens" value={latest ? num(latest.inputTokens) : '0'} />
            <KPITile title="Output tokens" value={latest ? num(latest.outputTokens) : '0'} />
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800 p-5 shadow-sm text-xs">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-3">Last 12 months</h3>
            {rows.length === 0 ? (
              <p className="text-slate-500">No AI usage has been recorded for this organisation yet.</p>
            ) : (
              <table className="w-full">
                <thead>
                  <tr className="text-left text-[11px] uppercase text-slate-500">
                    <th className="py-1.5">Month</th>
                    <th className="py-1.5 text-right">Input tokens</th>
                    <th className="py-1.5 text-right">Output tokens</th>
                    <th className="py-1.5 text-right">Cost</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.month} className="border-t border-slate-100">
                      <td className="py-1.5">{monthLabel(r.month.slice(0, 7), true)}</td>
                      <td className="py-1.5 text-right font-mono">{num(r.inputTokens)}</td>
                      <td className="py-1.5 text-right font-mono">{num(r.outputTokens)}</td>
                      <td className="py-1.5 text-right font-mono">{usdText(r.costMicroUsd)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}

      <div className="bg-slate-50 rounded-lg border border-slate-200 p-4 text-xs text-slate-600" role="note">
        Budget caps and per-feature switches (assistant, invoice extraction, auto-triage) cannot be changed here yet: the
        Vertex API has no endpoint for them.
      </div>
    </div>
  );
};
