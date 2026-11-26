import React from 'react';
import { cn } from '../../lib/utils';

export type StatusFamily = 'draft' | 'active' | 'warning' | 'done' | 'error' | 'info';
export type PriorityFamily = 'high' | 'medium' | 'low' | 'neutral';
export type CategoryFamily = 'teal' | 'sky' | 'cyan' | 'purple' | 'amber' | 'slate' | 'emerald';

export interface BadgeColorToken {
  bg: string;
  text: string;
  border: string;
  dot: string;
}

export const STATUS_STYLES: Record<StatusFamily, BadgeColorToken> = {
  draft: {
    bg: 'bg-[#F4F8FC]',
    text: 'text-[#71849A]',
    border: 'border-[#CBD5E1]/70',
    dot: 'bg-[#71849A]',
  },
  active: {
    bg: 'bg-[#DDF5F4]',
    text: 'text-[#008F87]',
    border: 'border-[#99E2DC]',
    dot: 'bg-[#008F87]',
  },
  warning: {
    bg: 'bg-[#FFF7ED]',
    text: 'text-[#C2410C]',
    border: 'border-[#FED7AA]',
    dot: 'bg-[#C2410C]',
  },
  done: {
    bg: 'bg-[#ECFDF5]',
    text: 'text-[#047857]',
    border: 'border-[#A7F3D0]',
    dot: 'bg-[#047857]',
  },
  error: {
    bg: 'bg-[#FEF2F2]',
    text: 'text-[#B91C1C]',
    border: 'border-[#FECACA]',
    dot: 'bg-[#B91C1C]',
  },
  info: {
    bg: 'bg-[#EAF3F8]',
    text: 'text-[#1493B8]',
    border: 'border-[#BAE6FD]',
    dot: 'bg-[#1493B8]',
  },
};

export const PRIORITY_STYLES: Record<PriorityFamily, BadgeColorToken> = {
  high: {
    bg: 'bg-[#FEE2E2]',
    text: 'text-[#B91C1C]',
    border: 'border-[#FECACA]',
    dot: 'bg-[#B91C1C]',
  },
  medium: {
    bg: 'bg-[#FFEDD5]',
    text: 'text-[#C2410C]',
    border: 'border-[#FED7AA]',
    dot: 'bg-[#C2410C]',
  },
  low: {
    bg: 'bg-[#DCFCE7]',
    text: 'text-[#15803D]',
    border: 'border-[#BBF7D0]',
    dot: 'bg-[#15803D]',
  },
  neutral: {
    bg: 'bg-[#F1F5F9]',
    text: 'text-[#334155]',
    border: 'border-[#CBD5E1]',
    dot: 'bg-[#334155]',
  },
};

export const CATEGORY_STYLES: Record<CategoryFamily, BadgeColorToken> = {
  teal: {
    bg: 'bg-[#CCFBF1]',
    text: 'text-[#115E59]',
    border: 'border-[#99F6E4]',
    dot: 'bg-[#115E59]',
  },
  sky: {
    bg: 'bg-[#F0F9FF]',
    text: 'text-[#0369A1]',
    border: 'border-[#BAE6FD]',
    dot: 'bg-[#0369A1]',
  },
  cyan: {
    bg: 'bg-[#ECFEFF]',
    text: 'text-[#0E7490]',
    border: 'border-[#A5F3FC]',
    dot: 'bg-[#0E7490]',
  },
  purple: {
    bg: 'bg-[#F3E8FF]',
    text: 'text-[#7E22CE]',
    border: 'border-[#E9D5FF]',
    dot: 'bg-[#7E22CE]',
  },
  amber: {
    bg: 'bg-[#FEF3C7]',
    text: 'text-[#92400E]',
    border: 'border-[#FDE68A]',
    dot: 'bg-[#92400E]',
  },
  slate: {
    bg: 'bg-[#F1F5F9]',
    text: 'text-[#334155]',
    border: 'border-[#CBD5E1]',
    dot: 'bg-[#334155]',
  },
  emerald: {
    bg: 'bg-[#ECFDF5]',
    text: 'text-[#047857]',
    border: 'border-[#A7F3D0]',
    dot: 'bg-[#047857]',
  },
};

export function resolveStatusFamily(status: string): StatusFamily {
  const lower = status.toLowerCase().trim();

  if (
    lower.includes('critical') ||
    lower.includes('error') ||
    lower.includes('breach') ||
    lower.includes('reject') ||
    lower.includes('overdue') ||
    lower.includes('fail') ||
    lower.includes('expired') ||
    lower.includes('non_compliant') ||
    lower.includes('non-compliant') ||
    lower.includes('poor') ||
    lower.includes('cancel')
  ) {
    return 'error';
  }

  if (
    lower.includes('warn') ||
    lower.includes('attention') ||
    lower.includes('at_risk') ||
    lower.includes('at risk') ||
    lower.includes('pending') ||
    lower.includes('hold') ||
    lower.includes('paused') ||
    lower.includes('partial') ||
    lower.includes('fair') ||
    lower.includes('preview') ||
    lower.includes('awaiting')
  ) {
    return 'warning';
  }

  if (
    lower.includes('healthy') ||
    lower.includes('done') ||
    lower.includes('complete') ||
    lower.includes('approved') ||
    lower.includes('verified') ||
    lower.includes('valid') ||
    lower.includes('matched') ||
    lower.includes('compliant') ||
    lower.includes('allocated') ||
    lower.includes('paid') ||
    lower.includes('converted') ||
    lower.includes('excellent') ||
    lower.includes('passed') ||
    lower.includes('pass') ||
    lower.includes('carried')
  ) {
    return 'done';
  }

  if (
    lower.includes('active') ||
    lower.includes('open') ||
    lower.includes('in_progress') ||
    lower.includes('in progress') ||
    lower.includes('dispatched') ||
    lower.includes('scheduled') ||
    lower.includes('good')
  ) {
    return 'active';
  }

  if (
    lower.includes('info') ||
    lower.includes('notice') ||
    lower.includes('new') ||
    lower.includes('triaged') ||
    lower.includes('assigned')
  ) {
    return 'info';
  }

  return 'draft';
}

export function resolvePriorityFamily(priority: string): PriorityFamily {
  const lower = priority.toLowerCase().trim();

  if (
    lower === 'p1' ||
    lower === 'l3' ||
    lower.includes('high') ||
    lower.includes('emergency') ||
    lower.includes('critical') ||
    lower.includes('mandatory')
  ) {
    return 'high';
  }

  if (
    lower === 'p2' ||
    lower === 'l2' ||
    lower.includes('medium') ||
    lower.includes('urgent')
  ) {
    return 'medium';
  }

  if (
    lower === 'p3' ||
    lower === 'l0' ||
    lower.includes('low') ||
    lower.includes('standard')
  ) {
    return 'low';
  }

  return 'neutral';
}

interface StatusBadgeProps {
  status: string;
  family?: StatusFamily;
  className?: string;
  dot?: boolean;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  status,
  family,
  className,
  dot = true,
}) => {
  const resolvedFamily = family || resolveStatusFamily(status);
  const styles = STATUS_STYLES[resolvedFamily];

  return (
    <span
      className={cn(
        'inline-flex items-center justify-center gap-1.5 min-w-[105px] px-3 py-1 rounded-full text-[11px] font-semibold border shadow-2xs tracking-tight transition-colors text-center whitespace-nowrap',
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

interface PriorityBadgeProps {
  priority: string;
  family?: PriorityFamily;
  className?: string;
}

export const PriorityBadge: React.FC<PriorityBadgeProps> = ({
  priority,
  family,
  className,
}) => {
  const resolvedFamily = family || resolvePriorityFamily(priority);
  const styles = PRIORITY_STYLES[resolvedFamily];

  return (
    <span
      className={cn(
        'inline-flex items-center justify-center w-12 py-0.5 rounded text-[11px] font-bold border text-center whitespace-nowrap',
        styles.bg,
        styles.text,
        styles.border,
        className
      )}
    >
      {priority}
    </span>
  );
};

interface CategoryBadgeProps {
  label: React.ReactNode;
  variant?: CategoryFamily;
  className?: string;
}

export const CategoryBadge: React.FC<CategoryBadgeProps> = ({
  label,
  variant = 'slate',
  className,
}) => {
  const styles = CATEGORY_STYLES[variant];

  return (
    <span
      className={cn(
        'inline-flex items-center justify-center gap-1.5 px-2.5 py-0.5 rounded-md text-[11px] font-semibold border text-center whitespace-nowrap',
        styles.bg,
        styles.text,
        styles.border,
        className
      )}
    >
      {label}
    </span>
  );
};
