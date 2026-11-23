import React from 'react';
import { cn } from '../../lib/utils';

export type StatusFamily = 'draft' | 'active' | 'warning' | 'done' | 'error';

interface StatusBadgeProps {
  status: string;
  family?: StatusFamily;
  className?: string;
  dot?: boolean;
}

const familyStyles: Record<StatusFamily, { bg: string; text: string; dot: string; border: string }> = {
  draft: {
    bg: 'bg-slate-100/80 dark:bg-slate-800/80',
    text: 'text-slate-600 dark:text-slate-300',
    dot: 'bg-slate-400',
    border: 'border-slate-200/80 dark:border-slate-700/60',
  },
  active: {
    bg: 'bg-sky-50 dark:bg-sky-950/50',
    text: 'text-sky-700 dark:text-sky-300',
    dot: 'bg-sky-500',
    border: 'border-sky-200/80 dark:border-sky-800/60',
  },
  warning: {
    bg: 'bg-amber-50 dark:bg-amber-950/50',
    text: 'text-amber-800 dark:text-amber-300',
    dot: 'bg-amber-500',
    border: 'border-amber-200/80 dark:border-amber-800/60',
  },
  done: {
    bg: 'bg-emerald-50 dark:bg-emerald-950/50',
    text: 'text-emerald-700 dark:text-emerald-300',
    dot: 'bg-emerald-500',
    border: 'border-emerald-200/80 dark:border-emerald-800/60',
  },
  error: {
    bg: 'bg-rose-50 dark:bg-rose-950/50',
    text: 'text-rose-700 dark:text-rose-300',
    dot: 'bg-rose-500',
    border: 'border-rose-200/80 dark:border-rose-800/60',
  },
};

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  status,
  family,
  className,
  dot = true,
}) => {
  let resolvedFamily: StatusFamily = family || 'draft';
  const lower = status.toLowerCase();

  if (!family) {
    if (lower.includes('active') || lower.includes('open') || lower.includes('in_progress') || lower.includes('dispatched')) {
      resolvedFamily = 'active';
    } else if (lower.includes('warn') || lower.includes('at_risk') || lower.includes('pending') || lower.includes('hold') || lower.includes('preview')) {
      resolvedFamily = 'warning';
    } else if (lower.includes('done') || lower.includes('complete') || lower.includes('approved') || lower.includes('verified') || lower.includes('valid') || lower.includes('matched') || lower.includes('carried')) {
      resolvedFamily = 'done';
    } else if (lower.includes('error') || lower.includes('breached') || lower.includes('reject') || lower.includes('overdue') || lower.includes('fail') || lower.includes('expired')) {
      resolvedFamily = 'error';
    }
  }

  const styles = familyStyles[resolvedFamily];

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium border shadow-soft-sm tracking-tight transition-colors',
        styles.bg,
        styles.text,
        styles.border,
        className
      )}
    >
      {dot && <span className={cn('w-1.5 h-1.5 rounded-full shrink-0', styles.dot)} aria-hidden="true" />}
      <span className="capitalize">{status.replace(/_/g, ' ')}</span>
    </span>
  );
};
