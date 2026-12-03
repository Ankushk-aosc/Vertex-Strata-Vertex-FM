import React, { useState } from 'react';
import { Copy, Sparkles } from 'lucide-react';
import { useCan } from '../../services/api/myPermissions';
import { ApiProblemError, apiWriteErrorMessage } from '../../services/api/vertexApi';
import { draftReply, inboundRoom, isAiUnavailable } from '../../services/api/aiApi';

const card = 'bg-white rounded-xl border border-[#E5EEF5] p-5 shadow-[0_1px_3px_rgba(8,41,74,0.03)]';
const input = 'w-full px-2.5 py-2 bg-white border border-[#D5E5F2] rounded-lg text-xs text-[#102747] focus:outline-none focus:ring-1 focus:ring-[#00B5A4]';
const labelCls = 'block text-[11px] font-bold text-[#334B68] mb-1';
const primary = 'bg-[#00B5A4] hover:bg-[#009B8C] text-white font-bold text-xs px-3.5 py-2 rounded-xl flex items-center gap-2 shrink-0 disabled:opacity-50 disabled:cursor-not-allowed';
const secondary = 'px-3.5 py-2 rounded-xl border border-[#D5E5F2] bg-white hover:bg-[#F4F8FC] text-[#102747] font-bold text-xs disabled:opacity-50 flex items-center gap-2';

/**
 * Draft a reply with the AI assistant (POST /ai/conversations, POST /ai/conversations/{id}/messages;
 * ai.assistant.use). The user pastes an inbound message; the draft shown is the model's own answer, for the user to
 * edit and copy. Nothing is sent to the owner from here.
 */
export const DraftReplyReview: React.FC = () => {
  const { can, loaded } = useCan();
  const [inbound, setInbound] = useState('');
  const [notes, setNotes] = useState('');
  const [draft, setDraft] = useState('');
  const [model, setModel] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const room = inboundRoom(notes);
  const tooLong = inbound.trim().length > room;

  const generate = async () => {
    setBusy(true);
    setError(null);
    setCopied(false);
    try {
      const r = await draftReply(inbound, notes);
      setDraft(r.message.content);
      setModel(r.model);
    } catch (e) {
      setError(isAiUnavailable(e) ? 'AI is not configured or is unavailable right now, so no draft was written. Ask your administrator to set up an AI provider, or try again shortly.' : e instanceof ApiProblemError
            ? apiWriteErrorMessage(e, 'The draft could not be generated.')
            : 'The Vertex API could not be reached, so no draft was written. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(draft);
      setCopied(true);
    } catch {
      setError('The draft could not be copied. Select the text and copy it instead.');
    }
  };

  if (loaded && !can('ai.assistant.use')) {
    return (
      <div className={card}>
        <h1 className="text-xl font-extrabold text-[#102747]">AI Draft Reply</h1>
        <p role="note" className="text-xs text-[#71849A] mt-2">
          Your role does not include the AI assistant.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4 font-sans">
      <div>
        <h1 className="text-xl font-extrabold text-[#102747]">AI Draft Reply</h1>
        <p className="text-xs text-slate-500 mt-0.5">Paste a message from an owner or resident and the AI assistant drafts a reply for you to check, edit and copy. Always review a draft before sending it.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className={card + ' space-y-3'}>
          <div>
            <label htmlFor="dr-inbound" className={labelCls}>
              Inbound message
            </label>
            <textarea id="dr-inbound" rows={12} className={input} value={inbound} onChange={(e) => setInbound(e.target.value)} placeholder="Paste the email or portal message here" />
            <p className={`text-[11px] mt-1 ${tooLong ? 'text-red-700 font-bold' : 'text-[#71849A]'}`}>
              {inbound.trim().length} / {room} characters{tooLong ? ': shorten the message to draft a reply.' : ''}
            </p>
          </div>
          <div>
            <label htmlFor="dr-notes" className={labelCls}>
              Notes for the reply (optional)
            </label>
            <textarea id="dr-notes" rows={3} maxLength={600} className={input} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Approve the request; payment plan of 3 months" />
          </div>
          <button type="button" className={primary} disabled={busy || !inbound.trim() || tooLong} onClick={generate}>
            <Sparkles className="w-4 h-4" /> {busy ? 'Drafting…' : 'Draft reply'}
          </button>
        </div>

        <div className={card + ' space-y-3'}>
          {error && (
            <p role="alert" className="p-2.5 rounded-lg border border-red-200 bg-red-50 text-xs text-red-700 font-medium">
              {error}
            </p>
          )}
          <div>
            <label htmlFor="dr-draft" className={labelCls}>
              Draft reply {model && <span className="font-normal text-[#71849A]">(written by {model}; check it before sending)</span>}
            </label>
            <textarea id="dr-draft" rows={16} className={input} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="The AI draft appears here." />
          </div>
          <button type="button" className={secondary} disabled={!draft} onClick={copy}>
            <Copy className="w-4 h-4" /> {copied ? 'Copied' : 'Copy draft'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default DraftReplyReview;
