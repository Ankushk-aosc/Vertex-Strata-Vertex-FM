/**
 * DataTable + FilterBar (docs/08-ux/TABLES.md, COMPONENTS.md): server-side cursor pagination (25 default), sortable
 * whitelisted columns, filter chips, row actions, row click → detail, money right-aligned, sticky header.
 * The table owns no data: `fetchPage` calls the API (cursor + sort + filters), so scope and tenant rules stay server-side.
 * Column chooser, bulk select, CSV export and saved views are not in this item (flagged).
 */
import { type ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import { EmptyState, ErrorState, type ProblemLike, Skeleton } from './states';

export interface Column<T> {
  key: string;
  header: string;
  cell?: (row: T) => ReactNode;
  /** Only whitelisted columns are sortable; the API rejects anything else (FILTERING.md). */
  sortable?: boolean;
  align?: 'left' | 'right';
}

export interface PageRequest {
  cursor?: string;
  sort?: string;
  filters: Record<string, string>;
  limit: number;
}

export interface PageResult<T> {
  data: T[];
  nextCursor: string | null;
}

export interface FilterChip {
  key: string;
  label: string;
  value: string;
}

export function FilterBar({ chips, onRemove, onClear }: { chips: FilterChip[]; onRemove: (key: string) => void; onClear?: () => void }) {
  if (chips.length === 0) return null;
  return (
    <div role="group" aria-label="Active filters" className="mb-2 flex flex-wrap items-center gap-2">
      {chips.map((c) => (
        <span key={c.key} className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-slate-50 px-2 py-0.5 text-sm">
          {c.label}: {c.value}
          <button type="button" aria-label={`Remove filter ${c.label}`} className="px-1" onClick={() => onRemove(c.key)}>
            ×
          </button>
        </span>
      ))}
      {onClear && (
        <button type="button" className="text-sm underline" onClick={onClear}>
          Clear all
        </button>
      )}
    </div>
  );
}

export interface DataTableProps<T> {
  caption: string;
  columns: Column<T>[];
  fetchPage: (req: PageRequest) => Promise<PageResult<T>>;
  rowKey: (row: T) => string;
  defaultSort?: string;
  filters?: FilterChip[];
  onFiltersChange?: (chips: FilterChip[]) => void;
  rowActions?: (row: T) => Array<{ label: string; onSelect: () => void }>;
  onRowClick?: (row: T) => void;
  pageSize?: number;
  empty?: ReactNode;
}

export function DataTable<T>({ caption, columns, fetchPage, rowKey, defaultSort, filters = [], onFiltersChange, rowActions, onRowClick, pageSize = 25, empty }: DataTableProps<T>) {
  const [sort, setSort] = useState(defaultSort);
  /** cursors[i] is the cursor that loads page i (page 0 has none). */
  const [cursors, setCursors] = useState<Array<string | undefined>>([undefined]);
  const [page, setPage] = useState(0);
  const [result, setResult] = useState<PageResult<T> | null>(null);
  const [error, setError] = useState<ProblemLike | null>(null);
  const [loading, setLoading] = useState(true);
  const filterValues = useMemo(() => Object.fromEntries(filters.map((f) => [f.key, f.value])), [filters]);
  const filterKey = JSON.stringify(filterValues);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setResult(await fetchPage({ cursor: cursors[page], sort, filters: filterValues, limit: pageSize }));
    } catch (e) {
      setError((e as ProblemLike) ?? { title: 'Could not load' });
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchPage, page, sort, filterKey, pageSize, cursors]);

  useEffect(() => {
    void load();
  }, [load]);

  // A new sort or filter set starts again from the first page (cursors are bound to one query shape).
  const reset = () => {
    setCursors([undefined]);
    setPage(0);
  };
  useEffect(reset, [sort, filterKey]);

  const toggleSort = (key: string) => setSort((s) => (s === key ? `-${key}` : key));
  const sortState = (key: string): 'ascending' | 'descending' | 'none' => (sort === key ? 'ascending' : sort === `-${key}` ? 'descending' : 'none');

  const next = () => {
    if (!result?.nextCursor) return;
    setCursors((c) => [...c.slice(0, page + 1), result.nextCursor!]);
    setPage((p) => p + 1);
  };

  return (
    <div>
      <FilterBar chips={filters} onRemove={(k) => onFiltersChange?.(filters.filter((f) => f.key !== k))} onClear={filters.length ? () => onFiltersChange?.([]) : undefined} />
      {error ? (
        <ErrorState problem={error} onRetry={() => void load()} />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <caption className="sr-only">{caption}</caption>
            <thead className="sticky top-0 bg-white">
              <tr>
                {columns.map((c) => (
                  <th key={c.key} scope="col" aria-sort={c.sortable ? sortState(c.key) : undefined} className={`border-b border-slate-300 px-2 py-1 font-medium ${c.align === 'right' ? 'text-right' : 'text-left'}`}>
                    {c.sortable ? (
                      <button type="button" onClick={() => toggleSort(c.key)} className="underline-offset-2 hover:underline">
                        {c.header}
                        <span aria-hidden="true">{sortState(c.key) === 'ascending' ? ' ▲' : sortState(c.key) === 'descending' ? ' ▼' : ''}</span>
                      </button>
                    ) : (
                      c.header
                    )}
                  </th>
                ))}
                {rowActions && (
                  <th scope="col" className="border-b border-slate-300 px-2 py-1">
                    <span className="sr-only">Actions</span>
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {loading && !result ? (
                <tr>
                  <td colSpan={columns.length + (rowActions ? 1 : 0)}>
                    <Skeleton />
                  </td>
                </tr>
              ) : (
                result?.data.map((row) => (
                  <tr key={rowKey(row)} data-row-key={rowKey(row)} className={onRowClick ? 'cursor-pointer hover:bg-slate-50' : ''} onClick={onRowClick ? () => onRowClick(row) : undefined}>
                    {columns.map((c) => (
                      <td key={c.key} className={`border-b border-slate-100 px-2 py-1 ${c.align === 'right' ? 'text-right tabular-nums' : ''}`}>
                        {c.cell ? c.cell(row) : String((row as Record<string, unknown>)[c.key] ?? '')}
                      </td>
                    ))}
                    {rowActions && (
                      <td className="border-b border-slate-100 px-2 py-1 text-right">
                        {rowActions(row).map((a) => (
                          <button
                            key={a.label}
                            type="button"
                            className="ml-2 underline"
                            onClick={(e) => {
                              e.stopPropagation();
                              a.onSelect();
                            }}
                          >
                            {a.label}
                          </button>
                        ))}
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
          {result && result.data.length === 0 && !loading && (empty ?? <EmptyState title="Nothing to show yet" />)}
          <nav aria-label={`${caption} pages`} className="mt-2 flex items-center gap-3 text-sm">
            <button type="button" disabled={page === 0 || loading} onClick={() => setPage((p) => p - 1)} className="rounded border border-slate-300 px-2 py-1 disabled:opacity-50">
              Previous
            </button>
            <span>Page {page + 1}</span>
            <button type="button" disabled={!result?.nextCursor || loading} onClick={next} className="rounded border border-slate-300 px-2 py-1 disabled:opacity-50">
              Next
            </button>
          </nav>
        </div>
      )}
    </div>
  );
}
