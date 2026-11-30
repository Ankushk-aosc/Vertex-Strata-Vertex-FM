/**
 * UX states (docs/08-ux/UX_STATES.md): Skeleton (loading), EmptyState (message + primary action), ErrorState (Problem
 * title + traceId copy + retry for 5xx/503), PermissionState / NotFound (never reveal existence), ConfirmDialog with
 * typed confirmation for destructive/financial actions (e.g. type "LOCK").
 */
import { AlertTriangle, Inbox, SearchX } from 'lucide-react';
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
    <div role="status" aria-label={label} aria-busy="true" className="vx-card space-y-3 p-5">
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} className="h-4 animate-pulse rounded-md bg-surface" style={{ width: `${90 - i * 10}%` }} />
      ))}
    </div>
  );
}

export function EmptyState({ title, action, help, icon }: { title: string; action?: ReactNode; help?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-xl border border-dashed border-surface-line bg-white px-6 py-10 text-center">
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-teal-pale text-teal-dark" aria-hidden="true">
        {icon ?? <Inbox className="h-5 w-5" />}
      </div>
      <p className="font-semibold text-heading">{title}</p>
      {help && <p className="mt-1 max-w-md text-sm text-muted">{help}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({ problem, onRetry }: { problem: ProblemLike; onRetry?: () => void }) {
  const retryable = (problem.status ?? 500) >= 500;
  return (
    <div role="alert" className="flex gap-3 rounded-xl border border-error-border bg-error-light p-4 text-[#7A1F18]">
      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-error" aria-hidden="true" />
      <div className="min-w-0">
        <p className="font-semibold">{problem.title ?? 'Something went wrong'}</p>
        {problem.detail && <p className="mt-1 text-sm">{problem.detail}</p>}
        <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
          {problem.traceId && (
            <button type="button" className="font-medium underline underline-offset-2" onClick={() => void navigator.clipboard?.writeText(problem.traceId!)}>
              Copy reference {problem.traceId.slice(0, 8)}
            </button>
          )}
          {retryable && onRetry && (
            <button type="button" className="rounded-lg border border-error-border bg-white px-3 py-1 font-medium hover:bg-error-light" onClick={onRetry}>
              Try again
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/** Not found and out of scope look the same (no enumeration). */
export function NotFoundState() {
  return (
    <EmptyState
      title="We couldn’t find that page"
      help="It may not exist, or you may not have access. Ask your administrator for access."
      icon={<SearchX className="h-5 w-5" />}
    />
  );
}

export function PermissionHint({ children }: { children: ReactNode }) {
  return <p className="text-sm text-muted">{children}</p>;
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy/50 p-4 backdrop-blur-sm" onKeyDown={(e) => e.key === 'Escape' && onCancel()}>
      <div role="alertdialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={descId} className="w-full max-w-md rounded-2xl border border-surface-line bg-white p-6 shadow-soft-lg">
        <h2 id={titleId} className="text-lg font-semibold text-heading">
          {title}
        </h2>
        <div id={descId} className="mt-2 text-sm text-body">
          {description}
        </div>
        {confirmWord && (
          <label className="mt-4 block text-sm font-medium text-heading">
            Type <strong>{confirmWord}</strong> to confirm
            <input
              ref={inputRef}
              className="mt-1.5 block w-full rounded-lg border border-surface-line px-3 py-2 font-normal focus:border-teal-dark"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              autoComplete="off"
            />
          </label>
        )}
        <div className="mt-6 flex justify-end gap-2">
          <button ref={cancelRef} type="button" className="rounded-lg border border-surface-line px-4 py-2 text-sm font-medium text-body hover:bg-surface-bg" onClick={onCancel}>
            Cancel
          </button>
          <button
            type="button"
            disabled={!ready}
            className={`rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50 ${destructive ? 'bg-error hover:bg-[#9E2D25]' : 'bg-teal-dark hover:bg-navy-600'}`}
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
