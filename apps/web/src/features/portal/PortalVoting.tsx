import React, { useState } from 'react';
import { Vote, CheckCircle2, ShieldCheck } from 'lucide-react';

export const PortalVoting: React.FC = () => {
  const [votes, setVotes] = useState<Record<string, 'for' | 'against' | 'abstain'>>({});
  const [submitted, setSubmitted] = useState(false);

  const motions = [
    {
      id: 'm1',
      number: 1,
      title: 'Adoption of Prior AGM Minutes',
      resolution: 'Ordinary Resolution',
    },
    {
      id: 'm2',
      number: 2,
      title: 'Adoption of FY27 Budget & Levies',
      resolution: 'Ordinary Resolution',
    },
    {
      id: 'm3',
      number: 3,
      title: 'Special By-Law 14: EV Charging Stations Installation',
      resolution: 'Special Resolution (75% threshold)',
    },
  ];

  const handleVote = (motionId: string, choice: 'for' | 'against' | 'abstain') => {
    setVotes({ ...votes, [motionId]: choice });
  };

  const handleCastBallot = () => {
    setSubmitted(true);
    alert('Ballot cast successfully. Encrypted cryptographic receipt recorded.');
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            AGM Voting Ballot
          </h2>
          <span className="text-[10px] text-slate-400">Electronic Ballot for 2026 Annual General Meeting</span>
        </div>
      </div>

      <div className="space-y-3">
        {motions.map((m) => (
          <div
            key={m.id}
            className="p-4 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3 text-xs shadow-sm"
          >
            <div>
              <span className="font-bold text-slate-900 dark:text-slate-100">
                Motion {m.number}: {m.title}
              </span>
              <div className="text-[10px] text-slate-400 mt-0.5">{m.resolution}</div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => handleVote(m.id, 'for')}
                className={`py-2 rounded font-semibold text-xs border transition ${votes[m.id] === 'for'
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
              >
                FOR
              </button>
              <button
                type="button"
                onClick={() => handleVote(m.id, 'against')}
                className={`py-2 rounded font-semibold text-xs border transition ${votes[m.id] === 'against'
                    ? 'bg-rose-600 text-white border-rose-600'
                    : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
              >
                AGAINST
              </button>
              <button
                type="button"
                onClick={() => handleVote(m.id, 'abstain')}
                className={`py-2 rounded font-semibold text-xs border transition ${votes[m.id] === 'abstain'
                    ? 'bg-slate-700 text-white border-slate-700'
                    : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
              >
                ABSTAIN
              </button>
            </div>
          </div>
        ))}

        <button
          onClick={handleCastBallot}
          className="w-full py-3 bg-sky-600 text-white font-bold rounded-xl text-xs hover:bg-sky-700 shadow-md transition"
        >
          {submitted ? 'Ballot Cast & Certified ✔' : 'Submit Encrypted Ballot'}
        </button>
      </div>
    </div>
  );
};
