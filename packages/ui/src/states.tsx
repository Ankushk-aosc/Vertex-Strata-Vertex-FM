/**
 * UX states (docs/08-ux/UX_STATES.md): Skeleton (loading), EmptyState (message + primary action), ErrorState (Problem
 * title + traceId copy + retry for 5xx/503), PermissionState / NotFound (never reveal existence), ConfirmDialog with
 * typed confirmation for destructive/financial actions (e.g. type "LOCK").
 */
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';

export interface ProblemLike {
  title?: string;
  status?: number;
  code?: string;
  detail?: string;
  traceId?: string;
  errors?: Array<{ path: string; code?: string; message: string }>;
}

export function Skeleton({ lines = 3, label = 'Loading' }: { lines?: number; label?: string }) {
  return (
    <div role="status" aria-label={label} aria-busy="true" className="space-y-2">
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} className="h-4 animate-pulse rounded bg-slate-200" style={{ width: `${90 - i * 10}%` }} />
      ))}
    </div>
  );
}

export function EmptyState({ title, action, help }: { title: string; action?: ReactNode; help?: ReactNode }) {
  return (
    <div className="rounded border border-dashed border-slate-300 p-6 text-center">
      <p className="font-medium">{title}</p>
      {action && <div className="mt-3">{action}</div>}
      {help && <p className="mt-2 text-sm text-slate-600">{help}</p>}
    </div>
  );
}

export function ErrorState({ problem, onRetry }: { problem: ProblemLike; onRetry?: () => void }) {
  const retryable = (problem.status ?? 500) >= 500;
  return (
    <div role="alert" className="rounded border border-red-300 bg-red-50 p-4 text-red-900">
      <p className="font-medium">{problem.title ?? 'Something went wrong'}</p>
      {problem.detail && <p className="mt-1 text-sm">{problem.detail}</p>}
      <div className="mt-2 flex items-center gap-3 text-sm">
        {problem.traceId && (
          <button type="button" className="underline" onClick={() => void navigator.clipboard?.writeText(problem.traceId!)}>
            Copy reference {problem.traceId.slice(0, 8)}
          </button>
        )}
        {retryable && onRetry && (
          <button type="button" className="rounded border border-red-400 px-2 py-1" onClick={onRetry}>
            Try again
          </button>
        )}
      </div>
    </div>
  );
}

/** Not found and out of scope look the same (no enumeration). */
export function NotFoundState() {
  return <EmptyState title="We couldn’t find that page" help="It may not exist, or you may not have access. Ask your administrator for access." />;
}

export function PermissionHint({ children }: { children: ReactNode }) {
  return <p className="text-sm text-slate-600">{children}</p>;
}

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: ReactNode;
  /** When set, the confirm button stays disabled until this exact word is typed (e.g. "LOCK"). */
  confirmWord?: string;
  confirmLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({ open, title, description, confirmWord, confirmLabel = 'Confirm', destructive = false, onConfirm, onCancel }: ConfirmDialogProps) {
  const [typed, setTyped] = useState('');
  const titleId = useId();
  const descId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    setTyped('');
    (confirmWord ? inputRef.current : cancelRef.current)?.focus();
  }, [open, confirmWord]);
  if (!open) return null;
  const ready = !confirmWord || typed === confirmWord;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onKeyDown={(e) => e.key === 'Escape' && onCancel()}>
      <div role="alertdialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={descId} className="w-full max-w-md rounded bg-white p-5 shadow-lg">
        <h2 id={titleId} className="text-lg font-semibold">
          {title}
        </h2>
        <div id={descId} className="mt-2 text-sm">
          {description}
        </div>
        {confirmWord && (
          <label className="mt-4 block text-sm">
            Type <strong>{confirmWord}</strong> to confirm
            <input ref={inputRef} className="mt-1 block w-full rounded border border-slate-300 px-2 py-1" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
          </label>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <button ref={cancelRef} type="button" className="rounded border border-slate-300 px-3 py-1" onClick={onCancel}>
            Cancel
          </button>
          <button type="button" disabled={!ready} className={`rounded px-3 py-1 text-white disabled:opacity-50 ${destructive ? 'bg-red-700' : 'bg-blue-700'}`} onClick={onConfirm}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
