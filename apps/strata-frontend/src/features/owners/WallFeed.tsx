import React, { useEffect, useState } from 'react';
import { EyeOff, Eye, Flag, Pin, PinOff, Send } from 'lucide-react';
import { fetchWall, moderateWallPost, postToWall, reportWallPost, type WallKind, type WallList, type WallPost } from '../../services/api/commsApi';
import { apiErrorMessage } from '../../services/api/vertexApi';
import { unkeyedWriteError } from '../finance/StrataFinanceMore';
import { Alert, Loading, Notice, dateTimeText, input, primary, small } from './ownerUi';

/**
 * A scheme's community or committee wall (GET/POST /strata/schemes/{id}/wall; strata.wall.post). Members post and report;
 * the API says whether the caller moderates, and only then are hide / pin offered. The caller checks strata.wall.post
 * before rendering this.
 */
export const WallFeed: React.FC<{ schemeId: string; wall: WallKind }> = ({ schemeId, wall }) => {
  const [list, setList] = useState<WallList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let active = true;
    setList(null);
    setError(null);
    fetchWall(schemeId, wall)
      .then((l) => active && setList(l))
      .catch((e) => active && setError(apiErrorMessage(e, 'The wall could not be loaded.')));
    return () => {
      active = false;
    };
  }, [schemeId, wall, tick]);

  const post = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = text.trim();
    if (!body) return;
    setBusy(true);
    setActionError(null);
    setNotice(null);
    try {
      await postToWall(schemeId, wall, body);
      setText('');
      setTick((n) => n + 1);
    } catch (err) {
      // No Idempotency-Key on this route: never suggest a blind retry after a lost answer.
      setActionError(unkeyedWriteError(err, 'The post could not be published.'));
    } finally {
      setBusy(false);
    }
  };

  const act = async (p: WallPost, what: 'report' | 'pin' | 'unpin' | 'hide' | 'unhide') => {
    setActionError(null);
    setNotice(null);
    try {
      if (what === 'report') {
        const r = await reportWallPost(p.id);
        setNotice(r.alreadyReported ? 'You had already reported this post.' : r.hidden ? 'Reported. The post is hidden until the strata manager reviews it.' : 'Reported to the strata manager.');
      } else {
        await moderateWallPost(p.id, what === 'pin' || what === 'unpin' ? { pinned: what === 'pin' } : { hidden: what === 'hide' });
      }
      setTick((n) => n + 1);
    } catch (err) {
      setActionError(unkeyedWriteError(err, 'That could not be done.'));
    }
  };

  return (
    <div className="space-y-3">
      <form onSubmit={(e) => void post(e)} className="flex flex-col sm:flex-row gap-2">
        <label htmlFor={`wall-${wall}-text`} className="sr-only">
          New post
        </label>
        <textarea
          id={`wall-${wall}-text`}
          rows={2}
          maxLength={4000}
          className={input}
          placeholder={wall === 'committee' ? 'Write to the committee…' : 'Write to the community…'}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <button type="submit" className={primary + ' self-end'} disabled={busy || !text.trim()}>
          <Send className="w-3.5 h-3.5" /> {busy ? 'Posting…' : 'Post'}
        </button>
      </form>
      <Alert text={actionError} />
      <Notice text={notice} />
      <Alert text={error} />
      {!list && !error && <Loading />}
      {list && list.data.length === 0 && <p className="text-xs text-[#334B68]">No posts on this wall yet.</p>}
      {list?.data.map((p) => (
        <article key={p.id} className={`rounded-xl border p-4 space-y-1.5 ${p.hidden ? 'border-dashed border-slate-300 bg-slate-50' : 'border-[#E5EEF5] bg-white'}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <strong className="text-xs text-[#102747]">{p.authorName}</strong>
              <span className="text-[10px] text-[#71849A] ml-2">{dateTimeText(p.createdAt)}</span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {p.pinned && <span className="px-2 py-0.5 rounded text-[10px] font-extrabold bg-amber-100 text-amber-800">Pinned</span>}
              {p.hidden && <span className="px-2 py-0.5 rounded text-[10px] font-extrabold bg-slate-200 text-slate-700">Hidden</span>}
              {list.moderator && (p.reportCount ?? 0) > 0 && <span className="px-2 py-0.5 rounded text-[10px] font-extrabold bg-red-50 text-red-700">{p.reportCount} reports</span>}
            </div>
          </div>
          <p className="text-xs text-slate-700 whitespace-pre-wrap">{p.body}</p>
          <div className="flex flex-wrap gap-1.5 pt-1">
            {list.moderator ? (
              <>
                <button type="button" className={small + ' inline-flex items-center gap-1'} onClick={() => void act(p, p.pinned ? 'unpin' : 'pin')}>
                  {p.pinned ? <PinOff className="w-3 h-3" /> : <Pin className="w-3 h-3" />} {p.pinned ? 'Unpin' : 'Pin'}
                </button>
                <button type="button" className={small + ' inline-flex items-center gap-1'} onClick={() => void act(p, p.hidden ? 'unhide' : 'hide')}>
                  {p.hidden ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />} {p.hidden ? 'Show' : 'Hide'}
                </button>
              </>
            ) : (
              <button type="button" className={small + ' inline-flex items-center gap-1'} onClick={() => void act(p, 'report')}>
                <Flag className="w-3 h-3" /> Report
              </button>
            )}
          </div>
        </article>
      ))}
    </div>
  );
};
