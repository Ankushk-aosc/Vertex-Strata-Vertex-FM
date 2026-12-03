import React from 'react';

/** Shared look for the Reports / Users / Settings panels (same classes as features/finance/TermDeposits.tsx). */
export const adminCls = {
  input: 'w-full px-2.5 py-1.5 bg-white border border-[#D5E5F2] rounded-lg text-xs text-[#102747] focus:outline-none focus:ring-1 focus:ring-[#00B5A4]',
  labelCls: 'block text-[11px] font-bold text-[#334B68] mb-1',
  primary: 'bg-[#00B5A4] hover:bg-[#009B8C] text-white font-bold text-xs px-3.5 py-2 rounded-xl flex items-center gap-2 shrink-0 disabled:opacity-50 disabled:cursor-not-allowed',
  secondary: 'px-3.5 py-2 rounded-xl border border-[#D5E5F2] bg-white hover:bg-[#F4F8FC] text-[#102747] font-bold text-xs disabled:opacity-50',
  small: 'px-2 py-1 rounded-lg border border-[#D5E5F2] bg-white hover:bg-[#F4F8FC] text-[#102747] font-bold text-[11px] disabled:opacity-50',
  th: 'py-2 px-2 text-left text-[11px] font-bold uppercase tracking-wider text-[#102747] whitespace-nowrap',
  td: 'py-2 px-2 text-xs text-[#334B68] whitespace-nowrap',
};

export const Alert: React.FC<{ text: string | null }> = ({ text }) =>
  text ? (
    <p role="alert" className="p-2.5 rounded-lg border border-red-200 bg-red-50 text-xs text-red-700 font-medium">
      {text}
    </p>
  ) : null;

export const NoAccess: React.FC = () => (
  <p className="mt-3 p-4 text-center text-xs text-[#71849A] border border-dashed border-[#D5E5F2] rounded-xl">You don't have access to this.</p>
);

export const Empty: React.FC<{ text: string }> = ({ text }) => <p className="p-4 text-center text-xs text-[#71849A] border border-dashed border-[#D5E5F2] rounded-xl">{text}</p>;

/** A clear statement that a screen has no backing API yet (nothing on it is invented). */
export const NotConfigurable: React.FC<{ what: string; children?: React.ReactNode }> = ({ what, children }) => (
  <div className="p-3 rounded-lg border border-amber-200 bg-amber-50 text-xs text-amber-800">
    <strong>{what} are not configurable yet.</strong> There is no API for them, so nothing is shown that the system does not hold. {children}
  </div>
);

export const dateTime = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString('en-AU', { dateStyle: 'medium', timeStyle: 'short' }) : '-');
