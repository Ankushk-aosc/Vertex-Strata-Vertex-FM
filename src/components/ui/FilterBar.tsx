import React, { useState, useEffect, useRef } from 'react';
import { Search, X, ChevronDown, Check } from 'lucide-react';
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

      {/* Search Input */}
      <div className="relative min-w-[260px] md:w-80">
        <Search className="w-4 h-4 text-[#71849A] absolute left-3 top-2.5" />
        <input
          type="text"
          value={internalSearch}
          onChange={handleSearch}
          placeholder={searchPlaceholder}
          className="w-full text-xs pl-9 pr-8 py-2 rounded-lg border border-[#E5EEF5] bg-white focus:outline-none focus:ring-1 focus:ring-[#00B5A4] focus:border-[#00B5A4] text-[#102747] placeholder-[#71849A] shadow-2xs transition font-medium"
        />
        {internalSearch && (
          <button
            type="button"
            onClick={handleClearSearch}
            className="absolute right-2.5 top-2.5 text-[#71849A] hover:text-[#102747] p-0.5 cursor-pointer"
            title="Clear search"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
};
