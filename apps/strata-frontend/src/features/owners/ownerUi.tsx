import React from 'react';

/** Shared look for the comms and owner portal screens (same classes as features/finance/TermDeposits). */
export const card = 'bg-white rounded-xl border border-[#E5EEF5] p-5 shadow-[0_1px_3px_rgba(8,41,74,0.03)]';
export const input = 'w-full px-2.5 py-1.5 bg-white border border-[#D5E5F2] rounded-lg text-xs text-[#102747] focus:outline-none focus:ring-1 focus:ring-[#00B5A4]';
export const labelCls = 'block text-[11px] font-bold text-[#334B68] mb-1';
export const primary = 'bg-[#00B5A4] hover:bg-[#009B8C] text-white font-bold text-xs px-3.5 py-2 rounded-xl flex items-center gap-2 shrink-0 disabled:opacity-50 disabled:cursor-not-allowed';
export const secondary = 'px-3.5 py-2 rounded-xl border border-[#D5E5F2] bg-white hover:bg-[#F4F8FC] text-[#102747] font-bold text-xs disabled:opacity-50';
export const small = 'px-2 py-1 rounded-lg border border-[#D5E5F2] bg-white hover:bg-[#F4F8FC] text-[#102747] font-bold text-[11px] disabled:opacity-50';
export const th = 'py-2 px-2 text-left text-[11px] font-bold uppercase tracking-wider text-[#102747] whitespace-nowrap';
export const td = 'py-2 px-2 text-xs text-[#334B68]';

export const Alert: React.FC<{ text: string | null }> = ({ text }) =>
  text ? (
    <p role="alert" className="p-2.5 rounded-lg border border-red-200 bg-red-50 text-xs text-red-700 font-medium">
      {text}
    </p>
  ) : null;

export const Notice: React.FC<{ text: string | null }> = ({ text }) =>
  text ? (
    <p role="status" className="p-2.5 rounded-lg border border-emerald-200 bg-emerald-50 text-xs text-emerald-800 font-medium">
      {text}
    </p>
  ) : null;

/** Shown instead of a request the API would refuse with 403. */
export const NoAccess: React.FC<{ what?: string }> = ({ what }) => (
  <p role="note" className="p-3 rounded-lg border border-[#E5EEF5] bg-[#F8FAFC] text-xs text-[#334B68]">
    You don&apos;t have access to this{what ? `: ${what}` : ''}.
  </p>
);

export const Loading: React.FC = () => (
  <p role="status" className="text-xs text-[#334B68]">
    Loading…
  </p>
);

/** "3 Dec 2026, 09:15" in the viewer's time zone; "—" when missing. */
export function dateTimeText(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-AU', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/** "3 Dec 2026" for a YYYY-MM-DD date. */
export function dateText(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(`${iso.slice(0, 10)}T00:00:00`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' });
}
