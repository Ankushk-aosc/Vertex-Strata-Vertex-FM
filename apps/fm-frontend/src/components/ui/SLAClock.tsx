import React, { useState, useEffect } from 'react';
import { Clock, AlertTriangle, AlertCircle } from 'lucide-react';
import { cn } from '../../lib/utils';
import { type SLAState } from '../../types/fm';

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
  const displayPercent = Math.min(100, Math.max(0, slaPercentUsed));

  return (
    <div
      className={cn(
        'inline-flex items-center justify-center gap-2 min-w-[155px] px-3 py-1 rounded-full text-xs font-sans font-bold text-[#102747] border transition-colors text-center',
        isBreached
          ? 'bg-rose-100 border-rose-300 dark:bg-rose-950/80 dark:border-rose-800'
          : isAtRisk
          ? 'bg-amber-100 border-amber-300 dark:bg-amber-950/80 dark:border-amber-800'
          : 'bg-slate-100 border-slate-200 dark:bg-slate-800 dark:border-slate-700',
        className
      )}
    >
      {isBreached ? (
        <AlertCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
      ) : isAtRisk ? (
        <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
      ) : (
        <Clock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
      )}
      <span className="font-sans font-bold text-[#102747] text-xs">{timeLeft}</span>
      <span className="font-sans font-bold text-[#102747] text-xs">({displayPercent}%)</span>
    </div>
  );
};
