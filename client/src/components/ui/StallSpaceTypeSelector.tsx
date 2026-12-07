import React from 'react';
import { Check, LayoutGrid } from 'lucide-react';

export type StallSpaceOption = 'BARE' | 'SHELL' | '';

interface StallSpaceTypeSelectorProps {
  value?: 'BARE' | 'SHELL' | '' | null;
  onChange: (nextValue: StallSpaceOption) => void;
  disabled?: boolean;
  compact?: boolean;
  label?: string;
}

/**
 * Optional Bare / Shell stall space selector shared across Company entry/edit forms.
 * Clicking an active option toggles it back to unselected (`''`) so it remains strictly optional.
 */
export const StallSpaceTypeSelector: React.FC<StallSpaceTypeSelectorProps> = ({
  value,
  onChange,
  disabled = false,
  compact = false,
  label = 'Stall Space Type',
}) => {
  const normalized = value === 'BARE' || value === 'SHELL' ? value : '';

  const handleToggle = (opt: 'BARE' | 'SHELL') => {
    if (disabled) return;
    onChange(normalized === opt ? '' : opt);
  };

  return (
    <div className={compact ? 'space-y-1.5' : 'space-y-2'}>
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
          <LayoutGrid className="w-3.5 h-3.5 text-[#09539b] dark:text-blue-400" />
          <span>{label}</span>
          <span className="text-slate-400 font-normal">(Optional — ticks Bare / Shell on Contract)</span>
        </label>
        {normalized && !disabled && (
          <button
            type="button"
            onClick={() => onChange('')}
            className="text-[11px] font-semibold text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 underline cursor-pointer"
          >
            Clear
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        {([
          {
            key: 'BARE' as const,
            title: 'Bare Space',
            subtitle: 'Open floor space only',
          },
          {
            key: 'SHELL' as const,
            title: 'Shell Scheme',
            subtitle: 'Built-up modular booth',
          },
        ] as const).map((opt) => {
          const isSelected = normalized === opt.key;
          return (
            <button
              key={opt.key}
              type="button"
              disabled={disabled}
              aria-pressed={isSelected}
              onClick={() => handleToggle(opt.key)}
              className={`flex items-center justify-between gap-2 rounded-xl border text-left transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                compact ? 'px-3 py-2' : 'px-3.5 py-2.5'
              } ${
                isSelected
                  ? 'border-[#09539b] bg-blue-50/90 dark:border-blue-400 dark:bg-blue-950/60 ring-2 ring-[#09539b]/20 text-[#012970] dark:text-blue-200 shadow-xs'
                  : 'border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 hover:border-slate-300 dark:hover:border-slate-600 text-slate-700 dark:text-slate-300'
              }`}
            >
              <div className="min-w-0">
                <div className="text-xs font-extrabold tracking-tight">{opt.title}</div>
                {!compact && (
                  <div className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate">
                    {opt.subtitle}
                  </div>
                )}
              </div>
              <span
                className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                  isSelected
                    ? 'bg-emerald-600 border-emerald-600 text-white'
                    : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-600'
                }`}
              >
                {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
