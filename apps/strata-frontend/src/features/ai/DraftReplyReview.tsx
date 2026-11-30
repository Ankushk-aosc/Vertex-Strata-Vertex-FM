import React, { useState } from 'react';
import { Sparkles, Send, Trash2, Mail, CheckCircle2, FileText } from 'lucide-react';

interface DraftItem {
  id: string;
  subject: string;
  from: string;
  lot: string;
  receivedAt: string;
  incomingEmail: string;
  aiDraft: string;
  citations: string[];
}

const MOCK_DRAFTS: DraftItem[] = [
  {
    id: 'DRF-401',
    subject: 'Re: Pet Approval Application — Lot 14 (SP-52891)',
    from: 'claire.henderson@gmail.com',
    lot: 'Lot 14 · SP-52891 Pacific Heights',
    receivedAt: 'Today, 09:42 AM',
    incomingEmail:
      'Hi Ishika,\n\nWe recently adopted a 6kg cavoodle and would like to know the process for registering him with the Owners Corporation under the current building by-laws.\n\nThanks,\nClaire',
    aiDraft:
      'Hi Claire,\n\nThank you for reaching out regarding your pet registration for Lot 14 at SP-52891 Pacific Heights.\n\nUnder Special By-Law 14 (Keeping of Animals), owners may keep one small domestic dog under 10kg provided written notice and vaccination records are lodged with the Strata Committee.\n\nPlease reply with a copy of your pet’s vaccination certificate and council registration so we can table it for formal acknowledgement at the next committee meeting.\n\nKind regards,\nIshika Bhatia\nVertex Strata Management',
    citations: ['Special By-Law 14 (Sec 3.2)', 'NSW Strata Schemes Management Act s137B'],
  },
  {
    id: 'DRF-402',
    subject: 'Re: Q4 Capital Works Levy Due Date Extension Request',
    from: 'm.patel@harbourassets.com.au',
    lot: 'Lot 22 · CTS-41920 Aria Victoria',
    receivedAt: 'Yesterday, 04:15 PM',
    incomingEmail:
      'Hello,\n\nCan we request a 14-day payment extension on our Q4 Capital Works levy instalment due 1 Dec? Happy to set up a direct debit.',
    aiDraft:
      'Dear M. Patel,\n\nThank you for contacting us regarding your Q4 Capital Works levy for Lot 22.\n\nUnder our Arrears & Payment Plan Policy, short-term payment arrangements up to 30 days can be approved without referral to debt recovery, noting statutory interest (10% p.a.) accrues from 30 days past the due date.\n\nI have attached a Direct Debit Authority form for your completion.\n\nWarm regards,\nIshika Bhatia',
    citations: ['Arrears Policy L1', 'VIC Owners Corporations Act s32'],
  },
];

export const DraftReplyReview: React.FC = () => {
  const [selectedId, setSelectedId] = useState(MOCK_DRAFTS[0].id);
  const [drafts, setDrafts] = useState<Record<string, string>>({
    'DRF-401': MOCK_DRAFTS[0].aiDraft,
    'DRF-402': MOCK_DRAFTS[1].aiDraft,
  });
  const [sentIds, setSentIds] = useState<string[]>([]);

  const active = MOCK_DRAFTS.find((d) => d.id === selectedId) || MOCK_DRAFTS[0];

  return (
    <div className="space-y-5 font-sans">
      <div>
        <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-purple-50 text-purple-700 text-[11px] font-bold mb-1">
          <Sparkles className="w-3.5 h-3.5" /> AI Copilot · SCR-302
        </div>
        <h1 className="text-xl font-extrabold text-[#102747]">AI Draft Reply Review</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Review, edit, and approve AI-generated owner email replies grounded in scheme by-laws.
        </p>
      </div>

      {/* Draft Selector Tabs */}
      <div className="flex flex-wrap gap-2">
        {MOCK_DRAFTS.map((d) => (
          <button
            key={d.id}
            onClick={() => setSelectedId(d.id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition cursor-pointer flex items-center gap-2 ${
              selectedId === d.id
                ? 'bg-[#08294A] text-white border-[#08294A]'
                : 'bg-white text-[#102747] border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Mail className="w-3.5 h-3.5" />
            {d.lot}
            {sentIds.includes(d.id) && <CheckCircle2 className="w-3.5 h-3.5 text-[#00B5A4]" />}
          </button>
        ))}
      </div>

      {/* Split Editor */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Left: Source Email */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <div className="border-b border-slate-100 pb-3">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Incoming Owner Email
            </span>
            <h3 className="text-sm font-extrabold text-[#102747] mt-1">{active.subject}</h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              From: <span className="font-semibold text-[#102747]">{active.from}</span> · {active.receivedAt}
            </p>
          </div>
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 whitespace-pre-line leading-relaxed min-h-[240px]">
            {active.incomingEmail}
          </div>
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-2">
              Grounded Citations Used by AI
            </span>
            <div className="flex flex-wrap gap-2">
              {active.citations.map((c) => (
                <span
                  key={c}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#DDF5F4] text-[#008F87] text-[11px] font-bold"
                >
                  <FileText className="w-3 h-3" /> {c}
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Editable AI Draft */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 flex flex-col justify-between gap-4">
          <div className="space-y-3 flex-1 flex flex-col">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#008F87]">
                  AI Proposed Draft
                </span>
                <h3 className="text-sm font-extrabold text-[#102747] mt-0.5">Editable Response</h3>
              </div>
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold">
                94% Confidence
              </span>
            </div>
            <textarea
              value={drafts[active.id] || ''}
              onChange={(e) => setDrafts((prev) => ({ ...prev, [active.id]: e.target.value }))}
              className="w-full flex-1 min-h-[260px] p-4 rounded-xl border border-slate-200 text-xs text-[#102747] leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#00B5A4]/30 focus:border-[#00B5A4]"
            />
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-slate-100">
            <button
              onClick={() => alert('Draft discarded')}
              className="px-3.5 py-2 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" /> Discard
            </button>
            <button
              onClick={() => setSentIds((prev) => (prev.includes(active.id) ? prev : [...prev, active.id]))}
              className="px-4 py-2 rounded-xl bg-[#00B5A4] hover:bg-[#008F87] text-white text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              {sentIds.includes(active.id) ? 'Sent to Owner ✓' : 'Approve & Send Reply'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default DraftReplyReview;
