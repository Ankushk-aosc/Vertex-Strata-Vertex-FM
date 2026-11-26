import React, { useState } from 'react';
import { Download, Settings2 } from 'lucide-react';
import { cn } from '../../lib/utils';

export interface Column<T> {
  key: string;
  header: string;
  render?: (item: T) => React.ReactNode;
  sortable?: boolean;
  align?: 'left' | 'center' | 'right';
  className?: string;
}

interface DataTableProps<T> {
  data: T[];
  columns: Column<T>[];
  keyExtractor: (item: T) => string;
  onRowClick?: (item: T) => void;
  bulkActions?: {
    label: string;
    action: (selectedIds: string[]) => void;
    isDestructive?: boolean;
  }[];
  defaultSortKey?: string;
  defaultSortDir?: 'asc' | 'desc';
  pageSize?: number;
  emptyState?: React.ReactNode;
  className?: string;
}

export function DataTable<T>({
  data,
  columns,
  keyExtractor,
  onRowClick,
  bulkActions,
  defaultSortKey,
  defaultSortDir = 'asc',
  pageSize = 25,
  emptyState,
  className,
}: DataTableProps<T>) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [sortKey, setSortKey] = useState<string | undefined>(defaultSortKey);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>(defaultSortDir);
  const [visibleColumns, setVisibleColumns] = useState<string[]>(columns.map((c) => c.key));
  const [showColumnChooser, setShowColumnChooser] = useState(false);

  const handleSelectAll = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.checked) {
      setSelectedIds(data.map(keyExtractor));
    } else {
      setSelectedIds([]);
    }
  };

  const handleToggleRow = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    );
  };

  const handleSort = (key: string) => {
    if (sortKey === key) {
      setSortDir(sortDir === 'asc' ? 'desc' : 'asc');
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  const filteredColumns = columns.filter((c) => visibleColumns.includes(c.key));

  return (
    <div className={cn('flex flex-col bg-white rounded-xl border border-[#E5EEF5] shadow-[0_1px_3px_rgba(8,41,74,0.03)] overflow-hidden', className)}>
      {/* Table Toolbar / Bulk Action Bar */}
      <div className="flex items-center justify-between px-4 py-2.5 bg-white border-b border-[#F0F5FA] text-xs text-[#334B68]">
        <div className="flex items-center gap-3">
          {selectedIds.length > 0 && (
            <div className="flex items-center gap-2 bg-[#E6F8F6] text-[#008F87] border border-[#00B5A4]/40 px-3 py-1 rounded-md font-bold">
              <span>{selectedIds.length} selected</span>
              <button
                onClick={() => setSelectedIds([])}
                className="underline hover:text-[#08294A] ml-1 text-xs font-semibold"
              >
                Clear
              </button>
            </div>
          )}

          {selectedIds.length > 0 && bulkActions && bulkActions.length > 0 && (
            <div className="flex items-center gap-2">
              {bulkActions.map((ba, idx) => (
                <button
                  key={idx}
                  onClick={() => ba.action(selectedIds)}
                  className={cn(
                    'px-2.5 py-1 font-bold rounded-md shadow-2xs text-xs transition cursor-pointer',
                    ba.isDestructive
                      ? 'bg-[#E65B51] text-white hover:bg-[#d4483e]'
                      : 'bg-white border border-[#E5EEF5] text-[#102747] hover:bg-[#F4F8FC]'
                  )}
                >
                  {ba.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 relative">
          <button
            onClick={() => {
              const csvContent = 'data:text/csv;charset=utf-8,' + [columns.map((c) => c.header).join(','), ...data.map((row: any) => columns.map((c) => `"${row[c.key] ?? ''}"`).join(','))].join('\n');
              const encodedUri = encodeURI(csvContent);
              const link = document.createElement('a');
              link.setAttribute('href', encodedUri);
              link.setAttribute('download', 'export.csv');
              document.body.appendChild(link);
              link.click();
              document.body.removeChild(link);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg border border-[#E5EEF5] bg-white text-[#102747] hover:bg-[#F4F8FC] hover:border-[#CBD5E1] transition shadow-2xs cursor-pointer"
            title="Export CSV"
          >
            <Download className="w-3.5 h-3.5 text-[#00B5A4]" />
            <span>Export CSV</span>
          </button>

          <button
            onClick={() => setShowColumnChooser(!showColumnChooser)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg border border-[#E5EEF5] bg-white text-[#102747] hover:bg-[#F4F8FC] hover:border-[#CBD5E1] transition shadow-2xs cursor-pointer"
          >
            <Settings2 className="w-3.5 h-3.5 text-[#71849A]" />
            <span>Columns</span>
          </button>

          {showColumnChooser && (
            <div className="absolute right-0 top-10 z-30 w-48 p-2 bg-white border border-[#E5EEF5] rounded-lg shadow-xl space-y-1">
              <span className="text-[10px] uppercase font-bold text-[#71849A] px-1">Visible Columns</span>
              {columns.map((col) => (
                <label key={col.key} className="flex items-center gap-2 px-2 py-1 hover:bg-[#F4F8FC] rounded cursor-pointer text-xs text-[#334B68]">
                  <input
                    type="checkbox"
                    checked={visibleColumns.includes(col.key)}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setVisibleColumns([...visibleColumns, col.key]);
                      } else {
                        setVisibleColumns(visibleColumns.filter((k) => k !== col.key));
                      }
                    }}
                    className="rounded text-[#00B5A4] focus:ring-[#00B5A4] w-3.5 h-3.5"
                  />
                  <span>{col.header}</span>
                </label>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Table Content */}
      <div className="overflow-x-auto border-t-2 border-[#CBD5E1]">
        <table className="w-full text-left text-xs border-collapse">
          <thead className="bg-[#F8FAFC] border-b border-[#E5EEF5] sticky top-0 z-10">
            <tr>
              {bulkActions && (
                <th className="w-8 p-3 text-center">
                  <input
                    type="checkbox"
                    checked={data.length > 0 && selectedIds.length === data.length}
                    onChange={handleSelectAll}
                    className="rounded border-[#CBD5E1] text-[#00B5A4] focus:ring-[#00B5A4] w-4 h-4 cursor-pointer"
                  />
                </th>
              )}
              {filteredColumns.map((col) => (
                <th
                  key={col.key}
                  className={cn(
                    'p-3 font-bold text-[#102747] select-none tracking-wider uppercase text-sm text-left',
                    col.align === 'right' && 'text-right',
                    col.align === 'center' && 'text-center',
                    col.align === 'left' && 'text-left',
                    col.className
                  )}
                >
                  <div className={cn('inline-flex items-center', col.align === 'right' ? 'justify-end' : col.align === 'center' ? 'justify-center' : 'justify-start')}>
                    <span>{col.header}</span>
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F0F5FA]">
            {data.length === 0 ? (
              <tr>
                <td colSpan={filteredColumns.length + (bulkActions ? 1 : 0)} className="p-8 text-center">
                  {emptyState || <span className="text-[#71849A]">No records found</span>}
                </td>
              </tr>
            ) : (
              data.map((item) => {
                const id = keyExtractor(item);
                const isSelected = selectedIds.includes(id);

                return (
                  <tr
                    key={id}
                    onClick={() => onRowClick && onRowClick(item)}
                    className={cn(
                      'transition-colors duration-100',
                      onRowClick && 'cursor-pointer hover:bg-[#F4F8FC]',
                      isSelected && 'bg-[#E6F8F6]/40'
                    )}
                  >
                    {bulkActions && (
                      <td className="w-8 p-3 text-center" onClick={(e) => handleToggleRow(id, e)}>
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => {}}
                          className="rounded border-[#CBD5E1] text-[#00B5A4] focus:ring-[#00B5A4] w-4 h-4 cursor-pointer"
                        />
                      </td>
                    )}
                    {filteredColumns.map((col) => (
                      <td
                        key={col.key}
                        className={cn(
                          'p-3 text-[#102747] align-middle font-bold text-xs text-left font-sans',
                          col.align === 'right' && 'text-right',
                          col.align === 'center' && 'text-center',
                          col.align === 'left' && 'text-left',
                          col.className
                        )}
                      >
                        {col.render ? col.render(item) : (item as any)[col.key]}
                      </td>
                    ))}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
