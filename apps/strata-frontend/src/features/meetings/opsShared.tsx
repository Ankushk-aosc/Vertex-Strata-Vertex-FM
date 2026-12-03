import React, { useEffect, useState } from 'react';
import { apiErrorMessage, fetchSchemes, type ApiSchemeItem } from '../../services/api/vertexApi';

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

export const NoAccess: React.FC = () => (
  <p role="note" className="p-3 rounded-lg border border-[#E5EEF5] bg-[#F8FAFC] text-xs text-[#334B68] font-medium">
    You don&apos;t have access to this.
  </p>
);

/** The schemes the user can reach, for the scheme picker; the first one is chosen. */
export function useSchemes(enabled: boolean): { schemes: ApiSchemeItem[] | null; schemeId: string; setSchemeId: (id: string) => void; error: string | null } {
  const [schemes, setSchemes] = useState<ApiSchemeItem[] | null>(null);
  const [schemeId, setSchemeId] = useState('');
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    fetchSchemes()
      .then((s) => {
        if (!active) return;
        setSchemes(s);
        setSchemeId((cur) => cur || s[0]?.id || '');
      })
      .catch((e) => active && setError(apiErrorMessage(e, 'The schemes could not be loaded.')));
    return () => {
      active = false;
    };
  }, [enabled]);
  return { schemes, schemeId, setSchemeId, error };
}

export const SchemePicker: React.FC<{ id: string; schemes: ApiSchemeItem[] | null; value: string; onChange: (id: string) => void }> = ({ id, schemes, value, onChange }) => (
  <div className="flex flex-wrap items-center gap-2 text-xs">
    <label htmlFor={id} className="font-bold text-[#334B68]">
      Scheme
    </label>
    <select id={id} className={input + ' w-72'} value={value} onChange={(e) => onChange(e.target.value)}>
      {(schemes ?? []).map((s) => (
        <option key={s.id} value={s.id}>
          {s.name} ({s.registrationNo})
        </option>
      ))}
    </select>
  </div>
);

export const SearchBox: React.FC<{ value: string; onChange: (v: string) => void; placeholder: string; label: string }> = ({ value, onChange, placeholder, label }) => (
  <input type="search" aria-label={label} className={input + ' sm:w-64'} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
);

export const dateTimeText = (iso: string | null) => (iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '—');
export const statusText = (s: string) => s.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
