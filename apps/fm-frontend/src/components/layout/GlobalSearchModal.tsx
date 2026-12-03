import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Building2, FileText, Loader2, Search, User, Wrench, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { problemText } from '../../lib/apiClient';
import {
  SEARCH_MAX_CHARS,
  SEARCH_MIN_CHARS,
  FM_SEARCH_TYPES,
  type SearchEntityType,
  type SearchHit,
  groupSearchHits,
  searchEntities,
  fmSearchLink,
} from '../../lib/searchApi';

interface GlobalSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
}

/** Typing pause before GET /search is called. */
const SEARCH_DEBOUNCE_MS = 250;

const TYPE_ICON: Partial<Record<SearchEntityType, React.ComponentType<{ className?: string }>>> = {
  property: Building2,
  asset: Wrench,
  work_order: Wrench,
  contact: User,
  document: FileText,
};

/** Static shortcuts to real FM routes, shown before the user has typed a search. */
const QUICK_LINKS: Array<{ label: string; to: string }> = [
  { label: 'Work orders', to: '/app/fm/work-orders' },
  { label: 'Ops centre', to: '/app/fm/ops-centre' },
  { label: 'Properties', to: '/app/fm/properties' },
  { label: 'Assets', to: '/app/fm/assets' },
  { label: 'Contacts', to: '/app/fm/contacts' },
  { label: 'Documents', to: '/app/documents' },
];

type SearchState = { status: 'idle' } | { status: 'loading' } | { status: 'done'; hits: SearchHit[] } | { status: 'error'; message: string };

export const GlobalSearchModal: React.FC<GlobalSearchModalProps> = ({ isOpen, onClose }) => {
  const [query, setQuery] = useState('');
  const [state, setState] = useState<SearchState>({ status: 'idle' });
  const [active, setActive] = useState(0);
  const navigate = useNavigate();
  const requestSeq = useRef(0);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        if (isOpen) onClose();
      } else if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // Start fresh each time the modal opens.
  useEffect(() => {
    if (!isOpen) {
      requestSeq.current++;
      setQuery('');
      setState({ status: 'idle' });
      setActive(0);
    }
  }, [isOpen]);

  // Debounced search; only the latest request's answer is shown.
  useEffect(() => {
    if (!isOpen) return;
    const q = query.trim();
    const seq = ++requestSeq.current;
    if (q.length < SEARCH_MIN_CHARS) {
      setState({ status: 'idle' });
      return;
    }
    setState({ status: 'loading' });
    const timer = setTimeout(() => {
      searchEntities(q, { types: FM_SEARCH_TYPES, limit: 20 })
        .then((hits) => {
          if (seq === requestSeq.current) setState({ status: 'done', hits });
        })
        .catch((e: unknown) => {
          if (seq === requestSeq.current) setState({ status: 'error', message: problemText(e, 'Search failed. Try again.') });
        });
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query, isOpen]);

  const groups = useMemo(() => (state.status === 'done' ? groupSearchHits(state.hits, FM_SEARCH_TYPES) : []), [state]);
  const flat = useMemo(() => groups.flatMap((g) => g.hits), [groups]);

  useEffect(() => setActive(0), [state]);

  if (!isOpen) return null;

  const go = (to: string | null) => {
    if (!to) return;
    navigate(to);
    onClose();
  };

  const onInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!flat.length) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => Math.min(i + 1, flat.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      go(fmSearchLink(flat[active]));
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-20 bg-slate-900/60 backdrop-blur-sm p-4" role="dialog" aria-modal="true" aria-label="Search">
      <div className="w-full max-w-xl bg-white dark:bg-slate-900 rounded-xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden animate-in fade-in zoom-in-95">
        <div className="flex items-center px-4 py-3 border-b border-slate-100 dark:border-slate-800">
          <Search className="w-4 h-4 text-slate-400 mr-3" />
          <input
            type="text"
            value={query}
            maxLength={SEARCH_MAX_CHARS}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onInputKeyDown}
            placeholder="Search work orders, assets, properties, contacts, documents... (Esc to close)"
            aria-label="Search"
            className="w-full bg-transparent text-sm text-slate-900 dark:text-slate-100 focus:outline-none"
            autoFocus
          />
          {state.status === 'loading' && <Loader2 className="w-4 h-4 text-slate-400 animate-spin mr-2" aria-label="Searching" />}
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600" aria-label="Close search">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto p-2 space-y-1">
          {state.status === 'idle' && (
            <div className="p-2">
              <div className="px-1 pb-1.5 text-[10px] font-bold uppercase tracking-wide text-slate-400">Quick navigation</div>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_LINKS.map((l) => (
                  <button key={l.to} type="button" onClick={() => go(l.to)} className="px-2.5 py-1 rounded-md bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200">
                    {l.label}
                  </button>
                ))}
              </div>
              <div className="pt-3 px-1 text-[11px] text-slate-400">Type at least {SEARCH_MIN_CHARS} characters to search.</div>
            </div>
          )}
          {state.status === 'loading' && <div className="p-8 text-center text-xs text-slate-400">Searching…</div>}
          {state.status === 'error' && (
            <div className="p-6 text-center text-xs text-rose-600" role="alert">
              {state.message}
            </div>
          )}
          {state.status === 'done' && flat.length === 0 && (
            <div className="p-8 text-center text-xs text-slate-400">No matching records found for "{query.trim()}".</div>
          )}
          {state.status === 'done' &&
            groups.map((g) => (
              <div key={g.type} className="pb-1">
                <div className="px-2 pt-2 pb-1 text-[10px] font-bold uppercase tracking-wide text-slate-400">{g.label}</div>
                {g.hits.map((hit) => {
                  const Icon = TYPE_ICON[hit.entityType] ?? FileText;
                  const link = fmSearchLink(hit);
                  const isActive = flat[active] === hit;
                  const body = (
                    <>
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-7 h-7 rounded-md bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-500 shrink-0">
                          <Icon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">{hit.title}</div>
                          {hit.subtitle && <div className="text-[11px] text-slate-400 truncate">{hit.subtitle}</div>}
                        </div>
                      </div>
                      {link && <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />}
                    </>
                  );
                  return link ? (
                    <button
                      key={`${hit.entityType}:${hit.entityId}`}
                      type="button"
                      onClick={() => go(link)}
                      onMouseEnter={() => setActive(flat.indexOf(hit))}
                      className={`w-full text-left flex items-center justify-between p-2.5 rounded-lg cursor-pointer transition text-xs ${isActive ? 'bg-slate-100 dark:bg-slate-800' : 'hover:bg-slate-100 dark:hover:bg-slate-800'}`}
                    >
                      {body}
                    </button>
                  ) : (
                    <div key={`${hit.entityType}:${hit.entityId}`} className={`flex items-center justify-between p-2.5 rounded-lg text-xs ${isActive ? 'bg-slate-50 dark:bg-slate-800/60' : ''}`}>
                      {body}
                    </div>
                  );
                })}
              </div>
            ))}
        </div>

        <div className="p-2.5 bg-slate-50 dark:bg-slate-800/60 border-t border-slate-100 dark:border-slate-800 flex justify-between text-[10px] text-slate-400">
          <span>
            Shortcuts: <strong>g d</strong> Dashboard • <strong>g o</strong> Ops centre • <strong>g w</strong> Work orders • <strong>/</strong> Filter
          </span>
          <span>
            Press <strong>Enter</strong> to open
          </span>
        </div>
      </div>
    </div>
  );
};
