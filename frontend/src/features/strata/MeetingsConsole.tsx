import React, { useState } from 'react';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { Calendar, Plus, Users, Vote, CheckCircle2 } from 'lucide-react';
import { formatDate } from '../../lib/utils';

export const MeetingsConsole: React.FC = () => {
  const [selectedMeeting] = useState({
    id: 'meet-01',
    title: '2026 Annual General Meeting (AGM)',
    scheme: 'The Pacific Heights (SP10492)',
    datetime: '2026-11-28T18:30:00Z',
    mode: 'Hybrid (Building Lounge & Zoom)',
    status: 'voting_open',
    quorumRequired: '25% (12 lots)',
    quorumCurrent: '31% (15 lots represented)',
    motions: [
      {
        id: 'm1',
        number: 1,
        title: 'Adoption of Prior AGM Minutes',
        type: 'Ordinary Resolution',
        votesFor: 14,
        votesAgainst: 0,
        status: 'carried',
      },
      {
        id: 'm2',
        number: 2,
        title: 'Adoption of FY27 Budget & Levies',
        type: 'Ordinary Resolution',
        votesFor: 13,
        votesAgainst: 2,
        status: 'carried',
      },
      {
        id: 'm3',
        number: 3,
        title: 'Special By-Law 14: EV Charging Stations Installation in Basement B1',
        type: 'Special Resolution (75% required)',
        votesFor: 12,
        votesAgainst: 3,
        status: 'pending',
      },
    ],
  });

  return (
    <div className="space-y-4 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 font-sans">
            Meetings & AGM Governance
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Meeting agendas, proxy delegations, statutory quorum verification, and ballot voting tallies
          </p>
        </div>

        <button
          onClick={() => alert('New meeting scheduled')}
          className="flex items-center gap-1.5 px-3.5 py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-lg text-xs font-semibold shadow-soft transition"
        >
          <Plus className="w-4 h-4" />
          <span>Schedule Meeting</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Left: Meeting Overview & Quorum Bar */}
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800/80 p-5 space-y-4 shadow-soft">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase text-slate-400 tracking-wider">Active Meeting</span>
            <StatusBadge status={selectedMeeting.status} />
          </div>

          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {selectedMeeting.title}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">{selectedMeeting.scheme}</p>
          </div>

          <div className="text-xs space-y-2 text-slate-600 dark:text-slate-300">
            <div><strong>Schedule:</strong> {formatDate(selectedMeeting.datetime)} at 6:30 PM</div>
            <div><strong>Mode:</strong> {selectedMeeting.mode}</div>
          </div>

          {/* Quorum Progress */}
          <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-lg space-y-2 text-xs">
            <div className="flex justify-between items-center">
              <span className="font-semibold text-slate-700 dark:text-slate-300">Quorum Status</span>
              <span className="text-emerald-600 font-bold flex items-center gap-1 text-[11px]">
                <CheckCircle2 className="w-3.5 h-3.5" /> Met ({selectedMeeting.quorumCurrent})
              </span>
            </div>
            <div className="w-full bg-slate-200 dark:bg-slate-700 h-2 rounded-full overflow-hidden">
              <div className="bg-emerald-500 h-full w-[31%]" />
            </div>
            <div className="text-[10px] text-slate-400">Statutory requirement: {selectedMeeting.quorumRequired}</div>
          </div>

          <div className="pt-2">
            <button
              onClick={() => alert('Meeting closed. Certified minutes published to Owner Portal.')}
              className="w-full py-2.5 bg-sky-600 text-white rounded-lg text-xs font-semibold hover:bg-sky-700 shadow-soft transition"
            >
              Conclude Meeting & Publish Minutes
            </button>
          </div>
        </div>

        {/* Right: Motions & Live Voting Tally */}
        <div className="lg:col-span-2 bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800/80 p-5 space-y-4 shadow-soft">
          <div className="flex items-center justify-between border-b pb-3 border-slate-100 dark:border-slate-800">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Agenda Motions & Live Voting ({selectedMeeting.motions.length})
            </h3>
            <span className="text-xs text-slate-400">Verified Electronic + Proxy Ballots</span>
          </div>

          <div className="space-y-3.5">
            {selectedMeeting.motions.map((m) => (
              <div
                key={m.id}
                className="p-4 rounded-xl border border-slate-200/80 dark:border-slate-800 space-y-2.5 text-xs hover:border-slate-300 dark:hover:border-slate-700 transition"
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-900 dark:text-slate-100 text-sm">
                    Motion {m.number}: {m.title}
                  </span>
                  <StatusBadge status={m.status} />
                </div>
                <div className="text-[11px] text-slate-500">{m.type}</div>

                <div className="flex items-center gap-6 pt-2 font-mono border-t border-slate-100 dark:border-slate-800/60">
                  <div>For: <strong className="text-emerald-600 font-sans">{m.votesFor}</strong></div>
                  <div>Against: <strong className="text-rose-600 font-sans">{m.votesAgainst}</strong></div>
                  <div>Resolution: <strong className="capitalize font-sans text-slate-700 dark:text-slate-200">{m.status}</strong></div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
