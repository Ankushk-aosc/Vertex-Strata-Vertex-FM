import React, { useState, useEffect, useRef } from 'react';
import { Search, X, ChevronDown, Check, Bookmark, Trash2 } from 'lucide-react';
import { cn } from '../../lib/utils';

export interface FilterDropdownOption {
  value: string;
  label: string;
  colorDot?: string;
}

export interface FilterChip {
  id: string;
  label: string;
  active: boolean;
  isDropdown?: boolean;
  dropdownConfig?: {
    selectedValues: string[];
    options: FilterDropdownOption[];
    onToggle: (value: string) => void;
    onClear: () => void;
  };
}

interface FilterBarProps {
  chips: FilterChip[];
  onToggleChip: (id: string) => void;
  onClearAll?: () => void;
  showAllButton?: boolean;
  isAllActive?: boolean;
  allLabel?: string;
  searchPlaceholder?: string;
  searchValue?: string;
  onSearchChange?: (val: string) => void;
  savedViewsKey?: string;
  onApplySavedView?: (activeChipIds: string[], searchText: string) => void;
  className?: string;
}

const DropdownChip: React.FC<{ chip: FilterChip }> = ({ chip }) => {
  const [isOpen, setIsOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  const config = chip.dropdownConfig;
  if (!config) return null;

  return (
    <div className="relative inline-block" ref={ref}>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className={cn(
          'inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs transition-all cursor-pointer select-none border',
          chip.active
            ? 'bg-[#E6F8F6] text-[#008F87] border-[#00B5A4] font-bold shadow-2xs'
            : 'bg-transparent border-transparent text-[#4A6585] hover:text-[#008F87] hover:bg-[#E6F8F6]/60 font-semibold'
        )}
      >
        <span>{chip.label}</span>
        {chip.active && (
          <span
            onClick={(e) => {
              e.stopPropagation();
              config.onClear();
            }}
            className="p-0.5 rounded-full hover:bg-[#00B5A4]/20 transition"
            title="Clear"
          >
            <X className="w-3 h-3 text-[#008F87]" />
          </span>
        )}
        <ChevronDown className={cn('w-3.5 h-3.5 transition-transform', isOpen && 'rotate-180')} />
      </button>

      {isOpen && (
        <div className="absolute left-0 top-full mt-1.5 w-52 bg-white rounded-xl border border-[#E5EEF5] shadow-lg py-1.5 z-50 text-xs animate-in fade-in zoom-in-95 duration-100">
          <button
            type="button"
            onClick={() => {
              config.onClear();
              setIsOpen(false);
            }}
            className={cn(
              'w-full px-3 py-1.5 text-left flex items-center justify-between transition cursor-pointer hover:bg-[#F4F8FC]',
              config.selectedValues.length === 0
                ? 'text-[#008F87] font-bold bg-[#E6F8F6]/50'
                : 'text-[#334B68] font-medium'
            )}
          >
            <span>All Priorities</span>
            {config.selectedValues.length === 0 && (
              <Check className="w-3.5 h-3.5 text-[#008F87]" />
            )}
          </button>

          <div className="h-px bg-[#F0F5FA] my-1" />

          {config.options.map((opt) => {
            const isSelected = config.selectedValues.includes(opt.value);
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  config.onToggle(opt.value);
                }}
                className={cn(
                  'w-full px-3 py-1.5 text-left flex items-center justify-between transition cursor-pointer hover:bg-[#F4F8FC]',
                  isSelected
                    ? 'text-[#008F87] font-bold bg-[#E6F8F6]/50'
                    : 'text-[#334B68] font-medium'
                )}
              >
                <div className="flex items-center gap-2">
                  {opt.colorDot && (
                    <span className={cn('w-2 h-2 rounded-full shrink-0', opt.colorDot)} />
                  )}
                  <span>{opt.label}</span>
                </div>
                {isSelected && <Check className="w-3.5 h-3.5 text-[#008F87]" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

export const FilterBar: React.FC<FilterBarProps> = ({
  chips,
  onToggleChip,
  onClearAll,
  showAllButton = true,
  isAllActive,
  allLabel = 'All',
  searchPlaceholder = 'Filter records (press / to focus)...',
  searchValue = '',
  onSearchChange,
  className,
}) => {
  const [internalSearch, setInternalSearch] = useState(searchValue);

  useEffect(() => {
    setInternalSearch(searchValue);
  }, [searchValue]);

  const handleSearch = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setInternalSearch(val);
    if (onSearchChange) onSearchChange(val);
  };

  const handleClearSearch = () => {
    setInternalSearch('');
    if (onSearchChange) onSearchChange('');
  };

  const allActive = isAllActive !== undefined ? isAllActive : chips.every((c) => !c.active);

  return (
    <div className={cn('flex flex-col md:flex-row md:items-center justify-between gap-3 py-2', className)}>
      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
        {/* All Filter Pill */}
        {showAllButton && (
          <button
            type="button"
            onClick={onClearAll}
            className={cn(
              'px-3.5 py-1 text-xs rounded-full transition-all cursor-pointer border select-none',
              allActive
                ? 'bg-[#E6F8F6] text-[#008F87] border-[#00B5A4] font-bold shadow-2xs'
                : 'bg-transparent border-transparent text-[#4A6585] hover:text-[#008F87] hover:bg-[#E6F8F6]/60 font-semibold'
            )}
          >
            {allLabel}
          </button>
        )}

        {/* Filter Chips & Dropdowns */}
        {chips.map((chip) => {
          if (chip.isDropdown && chip.dropdownConfig) {
            return <DropdownChip key={chip.id} chip={chip} />;
          }

          return (
            <button
              key={chip.id}
              type="button"
              onClick={() => onToggleChip(chip.id)}
              className={cn(
                'inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs transition-all cursor-pointer select-none border',
                chip.active
                  ? 'bg-[#E6F8F6] text-[#008F87] border-[#00B5A4] font-bold shadow-2xs'
                  : 'bg-transparent border-transparent text-[#4A6585] hover:text-[#008F87] hover:bg-[#E6F8F6]/60 font-semibold'
              )}
            >
              <span>{chip.label}</span>
              {chip.active && <X className="w-3 h-3 text-[#008F87] shrink-0" />}
            </button>
          );
        })}
      </div>

      {/* Search Input & Saved Views */}
      <div className="flex items-center gap-2">
        <div className="relative min-w-[220px] md:w-72">
          <Search className="w-4 h-4 text-[#71849A] absolute left-3 top-2.5" />
          <input
            type="text"
            data-filter-input="true"
            value={internalSearch}
            onChange={handleSearch}
            placeholder={searchPlaceholder}
            className="w-full text-xs pl-9 pr-8 py-2 rounded-lg border border-[#E5EEF5] bg-white focus:outline-none focus:ring-1 focus:ring-[#00B5A4] focus:border-[#00B5A4] text-[#102747] placeholder-[#71849A] shadow-2xs transition font-medium"
          />
          {internalSearch && (
            <button
              type="button"
              onClick={handleClearSearch}
              aria-label="Clear search"
              className="absolute right-2.5 top-2.5 text-[#71849A] hover:text-[#102747] p-0.5 cursor-pointer"
              title="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <SavedViewsButton
          storageKey={className ? `fv_${className.slice(0, 12)}` : 'fv_default'}
          chips={chips}
          search={internalSearch}
        />
      </div>
    </div>
  );
};

interface SavedView {
  name: string;
  chipIds: string[];
  search: string;
}

const SavedViewsButton: React.FC<{
  storageKey: string;
  chips: FilterChip[];
  search: string;
}> = ({ storageKey, chips, search }) => {
  const [open, setOpen] = useState(false);
  const [viewName, setViewName] = useState('');
  const [views, setViews] = useState<SavedView[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(storageKey) || '[]');
    } catch {
      return [];
    }
  });

  const saveCurrent = () => {
    if (!viewName.trim()) return;
    const next: SavedView[] = [
      ...views,
      { name: viewName.trim(), chipIds: chips.filter((c) => c.active).map((c) => c.id), search },
    ];
    setViews(next);
    localStorage.setItem(storageKey, JSON.stringify(next));
    setViewName('');
  };

  const deleteView = (idx: number) => {
    const next = views.filter((_, i) => i !== idx);
    setViews(next);
    localStorage.setItem(storageKey, JSON.stringify(next));
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-label="Saved views"
        className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-[#E5EEF5] bg-white hover:bg-[#F4F8FC] text-xs font-bold text-[#334B68] cursor-pointer"
        title="Saved Filter Views"
      >
        <Bookmark className="w-3.5 h-3.5 text-[#008F87]" />
        <span className="hidden sm:inline">Views</span>
      </button>

      {open && (
        <div className="absolute right-0 top-10 z-40 w-64 bg-white border border-[#E5EEF5] rounded-xl shadow-xl p-3 space-y-2.5 text-xs">
          <div className="font-bold text-[#102747]">Saved Views</div>
          <div className="flex gap-1.5">
            <input
              type="text"
              value={viewName}
              onChange={(e) => setViewName(e.target.value)}
              placeholder="View name..."
              className="flex-1 px-2 py-1 rounded border border-[#D5E5F2] text-xs"
            />
            <button
              type="button"
              onClick={saveCurrent}
              className="px-2.5 py-1 rounded bg-[#00B5A4] text-white font-bold cursor-pointer"
            >
              Save
            </button>
          </div>
          {views.length === 0 ? (
            <div className="text-[11px] text-[#71849A]">No saved views yet.</div>
          ) : (
            <div className="space-y-1 max-h-40 overflow-y-auto">
              {views.map((v, idx) => (
                <div key={idx} className="flex items-center justify-between px-2 py-1 rounded hover:bg-[#F4F8FC]">
                  <span className="font-semibold text-[#102747] truncate">{v.name}</span>
                  <button
                    type="button"
                    onClick={() => deleteView(idx)}
                    aria-label={`Delete view ${v.name}`}
                    className="text-rose-500 hover:text-rose-700 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
