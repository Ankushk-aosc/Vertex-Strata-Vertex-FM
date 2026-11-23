import React, { useState } from 'react';
import { Mail, Send, Users } from 'lucide-react';

export const CommsCampaigns: React.FC = () => {
  const [subject, setSubject] = useState('Important: Scheduled Fire Alarm Testing this Thursday');
  const [body, setBody] = useState(
    'Dear {{owner_name}},\n\nPlease be advised that annual fire alarm and loudspeaker testing will occur on Thursday 27 Nov between 9:00 AM and 1:00 PM at The Pacific Heights.\n\nTechnicians from FireSafety Australia will require audible alarm sounding intermittently.\n\nRegards,\nHorizon Strata Management'
  );
  const [audienceCount] = useState(48);
  const [channels, setChannels] = useState<{ email: boolean; sms: boolean; portal: boolean }>({
    email: true,
    sms: false,
    portal: true,
  });

  return (
    <div className="space-y-4 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 font-sans">
            Communications & Resident Broadcasts
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Multi-channel resident broadcast with merge tags, SMS triggers, and delivery audit
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => alert('Test email sent to s.jenkins@horizonstrata.com.au')}
            className="px-3 py-1.5 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-lg text-xs font-semibold hover:bg-slate-50 transition shadow-soft-sm"
          >
            Send Test Preview
          </button>
          <button
            onClick={() => alert(`Campaign dispatched to ${audienceCount} owners across selected channels.`)}
            className="flex items-center gap-1.5 px-4 py-1.5 bg-sky-600 text-white rounded-lg text-xs font-semibold hover:bg-sky-700 shadow-soft transition"
          >
            <Send className="w-4 h-4" />
            <span>Dispatch Broadcast ({audienceCount} Recipients)</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Editor */}
        <div className="lg:col-span-2 bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800/80 p-5 space-y-4 text-xs shadow-soft">
          <div>
            <label className="block text-slate-500 mb-1 font-medium">Broadcast Subject Line *</label>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 dark:bg-slate-800 font-semibold text-sm"
            />
          </div>

          <div>
            <div className="flex justify-between items-center mb-1">
              <label className="text-slate-500 font-medium">Message Body with Merge Tags</label>
              <span className="text-[10px] text-slate-400">Supported: &#123;&#123;owner_name&#125;&#125;, &#123;&#123;lot_number&#125;&#125;, &#123;&#123;scheme_name&#125;&#125;</span>
            </div>
            <textarea
              rows={8}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className="w-full p-3 rounded-lg border border-slate-300 dark:border-slate-700 dark:bg-slate-800 font-mono text-xs leading-relaxed"
            />
          </div>

          {/* Delivery Channels */}
          <div>
            <label className="block text-slate-500 mb-2 font-medium">Delivery Channels</label>
            <div className="flex flex-wrap gap-4">
              <label className="flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={channels.email}
                  onChange={(e) => setChannels({ ...channels, email: e.target.checked })}
                  className="rounded text-sky-600 focus:ring-sky-500"
                />
                <span>Email Broadcast (PDF attachment)</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={channels.sms}
                  onChange={(e) => setChannels({ ...channels, sms: e.target.checked })}
                  className="rounded text-sky-600 focus:ring-sky-500"
                />
                <span>SMS Alert</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={channels.portal}
                  onChange={(e) => setChannels({ ...channels, portal: e.target.checked })}
                  className="rounded text-sky-600 focus:ring-sky-500"
                />
                <span>Owner Portal Wall Push</span>
              </label>
            </div>
          </div>
        </div>

        {/* Live Audience & Preview */}
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800/80 p-5 space-y-4 text-xs shadow-soft">
          <div className="flex items-center gap-2 border-b pb-3 border-slate-100 dark:border-slate-800">
            <Users className="w-4 h-4 text-sky-600" />
            <h3 className="font-bold text-slate-900 dark:text-slate-100">Target Audience Reach</h3>
          </div>

          <div className="p-5 bg-sky-50/70 dark:bg-sky-950/40 rounded-xl border border-sky-200/80 dark:border-sky-800 text-center">
            <div className="text-3xl font-bold text-sky-700 dark:text-sky-300 font-mono">
              {audienceCount}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              Registered lot owners in The Pacific Heights
            </div>
          </div>

          <div className="space-y-2 text-slate-500">
            <div className="flex justify-between">
              <span>Opted into email notices:</span>
              <span className="font-semibold text-slate-800 dark:text-slate-200">48 / 48 (100%)</span>
            </div>
            <div className="flex justify-between">
              <span>Mobile SMS numbers valid:</span>
              <span className="font-semibold text-slate-800 dark:text-slate-200">45 / 48 (94%)</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
