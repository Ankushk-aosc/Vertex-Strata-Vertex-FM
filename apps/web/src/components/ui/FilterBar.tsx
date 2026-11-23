import React, { useState } from 'react';
import { Search, X, SlidersHorizontal, Bookmark } from 'lucide-react';
import { cn } from '../../lib/utils';

export interface FilterChip {
  id: string;
  label: string;
  active: boolean;
}

interface FilterBarProps {
  chips: FilterChip[];
  onToggleChip: (id: string) => void;
  searchPlaceholder?: string;
  searchValue?: string;
  onSearchChange?: (val: string) => void;
  savedViews?: { id: string; name: string }[];
  activeViewId?: string;
  onSelectView?: (viewId: string) => void;
  className?: string;
}

export const FilterBar: React.FC<FilterBarProps> = ({
  chips,
  onToggleChip,
  searchPlaceholder = 'Filter records (press / to focus)...',
  searchValue = '',
  onSearchChange,
  savedViews = [
    { id: 'all', name: 'All' },
    { id: 'active', name: 'Active only' },
    { id: 'attention', name: 'Needs attention' },
  ],
  activeViewId = 'all',
  onSelectView,
  className,
}) => {
  const [internalSearch, setInternalSearch] = useState(searchValue);

  const handleSearch = (e: React.ChangeEvent<HTMLInputElement>) => {
    setInternalSearch(e.target.value);
    if (onSearchChange) onSearchChange(e.target.value);
  };

  return (
    <div className={cn('flex flex-col md:flex-row md:items-center justify-between gap-3 py-2', className)}>
      <div className="flex flex-wrap items-center gap-2">
        {/* Saved Views Tabs */}
        {savedViews && savedViews.length > 0 && (
          <div className="flex items-center rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 mr-2">
            {savedViews.map((view) => (
              <button
                key={view.id}
                onClick={() => onSelectView && onSelectView(view.id)}
                className={cn(
                  'px-2.5 py-1 text-xs font-medium rounded-md transition-all',
                  activeViewId === view.id
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
                )}
              >
                {view.name}
              </button>
            ))}
          </div>
        )}

        {/* Filter Chips */}
        {chips.map((chip) => (
          <button
            key={chip.id}
            onClick={() => onToggleChip(chip.id)}
            className={cn(
              'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border transition-colors',
              chip.active
                ? 'bg-sky-50 dark:bg-sky-950/60 border-sky-300 dark:border-sky-800 text-sky-700 dark:text-sky-300'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-slate-300'
            )}
          >
            <span>{chip.label}</span>
            {chip.active && <X className="w-3 h-3 text-sky-600" />}
          </button>
        ))}
      </div>

      {/* Search Input */}
      <div className="relative min-w-[240px]">
        <Search className="w-4 h-4 text-slate-400 absolute left-2.5 top-2.5" />
        <input
          type="text"
          value={internalSearch}
          onChange={handleSearch}
          placeholder={searchPlaceholder}
          className="w-full text-xs pl-8 pr-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-1 focus:ring-sky-500"
        />
      </div>
    </div>
  );
};
