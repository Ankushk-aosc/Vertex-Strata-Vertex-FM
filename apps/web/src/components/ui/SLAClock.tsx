import React, { useState, useEffect } from 'react';
import { Clock, AlertTriangle, AlertCircle } from 'lucide-react';
import { cn } from '../../lib/utils';
import { SLAState } from '../../types/fm';

interface SLAClockProps {
  dueIsoString: string;
  slaPercentUsed: number;
  slaState: SLAState;
  className?: string;
}

export const SLAClock: React.FC<SLAClockProps> = ({
  dueIsoString,
  slaPercentUsed,
  slaState,
  className,
}) => {
  const [timeLeft, setTimeLeft] = useState('');

  useEffect(() => {
    const updateCountdown = () => {
      const now = new Date().getTime();
      const target = new Date(dueIsoString).getTime();
      const diff = target - now;

      if (diff <= 0) {
        setTimeLeft('BREACHED');
        return;
      }

      const hours = Math.floor(diff / (1000 * 60 * 60));
      const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
      setTimeLeft(`${hours}h ${minutes}m left`);
    };

    updateCountdown();
    const interval = setInterval(updateCountdown, 60000);
    return () => clearInterval(interval);
  }, [dueIsoString]);

  const isBreached = slaState === 'breached' || slaPercentUsed >= 100;
  const isAtRisk = slaState === 'at_risk' || slaPercentUsed >= 80;

  return (
    <div
      className={cn(
        'inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-mono font-medium border transition-colors',
        isBreached
          ? 'bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/80 dark:text-rose-200 dark:border-rose-800 animate-pulse'
          : isAtRisk
          ? 'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/80 dark:text-amber-200 dark:border-amber-800'
          : 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
        className
      )}
    >
      {isBreached ? (
        <AlertCircle className="w-3.5 h-3.5 text-rose-600" />
      ) : isAtRisk ? (
        <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
      ) : (
        <Clock className="w-3.5 h-3.5 text-slate-500" />
      )}
      <span>{timeLeft}</span>
      <span className="text-[10px] opacity-75">({slaPercentUsed}%)</span>
    </div>
  );
};
