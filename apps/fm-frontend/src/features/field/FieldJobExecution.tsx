import React, { useCallback, useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, MapPin } from 'lucide-react';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { problemText } from '../../lib/apiClient';
import {
  ACTION_TEXT,
  checkInJob,
  currentPosition,
  fetchFieldWorkOrder,
  HOLD_REASONS,
  logTime,
  nextActions,
  tickChecklist,
  transitionJob,
  type ApiFieldWorkOrder,
  type ExecuteTarget,
} from '../../lib/fieldApi';
import { fetchPropertyOptions } from '../../lib/fmApi';
import { useCan } from '../../lib/myPermissions';

const card = 'bg-white p-4 rounded-xl border border-[#E5EEF5] shadow-[0_2px_8px_rgba(8,41,74,0.04)] space-y-3 text-xs';
const btn = 'w-full py-2.5 rounded-xl text-xs font-bold transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';

/**
 * One job for its assignee (fm.workorder.execute): accept / decline, check in, start, tick the checklist, record time,
 * hold and complete — each a real call to the work-order API, which enforces the state machine and its guards.
 */
export const FieldJobExecution: React.FC = () => {
  const { id = '' } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { can } = useCan();
  const canExecute = can('fm.workorder.execute');
  const [wo, setWo] = useState<ApiFieldWorkOrder | null>(null);
  const [propertyName, setPropertyName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [minutes, setMinutes] = useState('');
  const [holdReason, setHoldReason] = useState<string>(HOLD_REASONS[0][0]);

  const load = useCallback(async () => {
    try {
      const w = await fetchFieldWorkOrder(id);
      setWo(w);
      const props = await fetchPropertyOptions().catch(() => []);
      setPropertyName(props.find((p) => p.id === w.propertyId)?.name ?? '');
    } catch (e) {
      setError(problemText(e, 'The job could not be loaded.'));
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const run = async (what: () => Promise<unknown>, done: string) => {
    setBusy(true);
    setError(null);
    setNote(null);
    try {
      await what();
      setNote(done);
      await load();
    } catch (e) {
      setError(problemText(e, 'The job could not be updated.'));
    } finally {
      setBusy(false);
    }
  };

  const move = (to: ExecuteTarget) => run(() => transitionJob(id, to, to === 'on_hold' ? { reason: holdReason } : undefined), `Job moved to ${to.replace(/_/g, ' ')}.`);
  const checkIn = () => run(async () => checkInJob(id, await currentPosition()), 'Checked in on site.');
  const toggle = (itemId: string, done: boolean) => run(() => tickChecklist(id, [{ id: itemId, done }]), done ? 'Checklist item ticked.' : 'Checklist item cleared.');
  const addTime = () => {
    const m = Math.round(Number(minutes));
    if (!m || m < 1) return;
    void run(() => logTime(id, m), `${m} minutes recorded.`).then(() => setMinutes(''));
  };

  const back = (
    <button type="button" onClick={() => navigate('/field')} className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1493B8] hover:text-[#0D4775] transition cursor-pointer">
      <ArrowLeft className="w-3.5 h-3.5" /> Back to My Jobs
    </button>
  );

  if (!wo) {
    return (
      <div className="space-y-4 font-sans">
        {back}
        {error ? (
          <p role="alert" className="p-2.5 rounded-lg border border-red-200 bg-red-50 text-xs text-red-700 font-medium">
            {error}
          </p>
        ) : (
          <p className="text-xs text-[#71849A]">Loading the job…</p>
        )}
      </div>
    );
  }

  const actions = canExecute ? nextActions(wo.status) : [];
  const inProgress = wo.status === 'in_progress';
  const canCheckIn = canExecute && (wo.status === 'accepted' || wo.status === 'in_progress');
  const checklist = wo.checklist ?? [];

  return (
    <div className="space-y-4 font-sans max-w-full overflow-x-hidden">
      {back}

      {note && (
        <div role="status" className="p-2.5 rounded-lg bg-[#E6F8F6] border border-[#00B5A4]/40 text-[#008F87] text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{note}</span>
        </div>
      )}
      {error && (
        <p role="alert" className="p-2.5 rounded-lg border border-red-200 bg-red-50 text-xs text-red-700 font-medium">
          {error}
        </p>
      )}

      <div className={card}>
        <div className="flex justify-between items-center">
          <span className="font-bold text-[#102747] text-base">{wo.number}</span>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#FEF3C7] text-[#92400E] border border-[#FDE68A]">{wo.priority}</span>
            <StatusBadge status={wo.status} />
          </div>
        </div>
        <div className="text-[#334B68] font-semibold">{wo.description}</div>
        <div className="text-[#71849A] text-[11px] font-medium">
          {[propertyName, wo.category, wo.holdReason ? `On hold: ${wo.holdReason.replace(/_/g, ' ')}` : ''].filter(Boolean).join(' · ')}
        </div>
        {wo.assignment?.scheduledStart && <div className="text-[#71849A] text-[11px]">Scheduled {new Date(wo.assignment.scheduledStart).toLocaleString('en-AU')}</div>}
      </div>

      {canCheckIn && (
        <button type="button" disabled={busy} onClick={() => void checkIn()} className={`${btn} border border-[#00B5A4] text-[#008F87] bg-white flex items-center justify-center gap-1.5`}>
          <MapPin className="w-3.5 h-3.5" /> Check in on site
        </button>
      )}

      <div className={card}>
        <h3 className="font-bold text-[#102747]">Checklist</h3>
        {checklist.length === 0 && <p className="text-[#71849A]">This job has no checklist.</p>}
        {checklist.map((c) => (
          <label key={c.id} className="flex items-center gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={!!c.done}
              disabled={!canExecute || !inProgress || busy}
              onChange={(e) => void toggle(c.id, e.target.checked)}
              className="rounded accent-[#00B5A4] w-4 h-4 cursor-pointer"
            />
            <span className="text-[#334B68] font-medium">
              {c.label}
              {c.required ? ' *' : ''}
            </span>
          </label>
        ))}
        {checklist.length > 0 && !inProgress && <p className="text-[11px] text-[#71849A]">Items are ticked while the work is in progress.</p>}
      </div>

      {canExecute && (inProgress || wo.status === 'on_hold') && (
        <div className={card}>
          <h3 className="font-bold text-[#102747]">Record time</h3>
          <div className="flex gap-2">
            <input aria-label="Minutes on site" type="number" min="1" max="1440" value={minutes} onChange={(e) => setMinutes(e.target.value)} placeholder="Minutes" className="flex-1 px-3 py-2 rounded-lg border border-[#CBD5E1]" />
            <button type="button" disabled={busy || !minutes} onClick={addTime} className="px-4 py-2 rounded-lg bg-[#08294A] text-white font-bold disabled:opacity-50">
              Add
            </button>
          </div>
        </div>
      )}

      {actions.includes('on_hold') && (
        <div className="flex items-center gap-2 text-xs">
          <label htmlFor="hold-reason" className="font-semibold text-[#334B68]">
            Hold reason
          </label>
          <select id="hold-reason" value={holdReason} onChange={(e) => setHoldReason(e.target.value)} className="flex-1 px-3 py-2 rounded-lg border border-[#CBD5E1]">
            {HOLD_REASONS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </div>
      )}

      {actions.map((to) => (
        <button
          type="button"
          key={to}
          disabled={busy}
          onClick={() => void move(to)}
          className={`${btn} ${to === 'declined' || to === 'on_hold' ? 'bg-white border border-[#CBD5E1] text-[#102747]' : 'bg-[#00B5A4] hover:bg-[#008F87] text-white shadow-md'}`}
        >
          {ACTION_TEXT[to]}
        </button>
      ))}

      {actions.includes('completed') && (
        <p className="text-[11px] text-[#71849A]">
          Completing needs the required checklist items done and time recorded. Photo evidence cannot be uploaded from the field app yet, so the
          API will refuse completion for a category that requires a photo.
        </p>
      )}
      {!canExecute && <p className="text-[11px] text-[#71849A]">You can view this job but not work on it.</p>}
    </div>
  );
};
