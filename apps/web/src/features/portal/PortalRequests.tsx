import React, { useState } from 'react';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { Plus, Camera, Send, CheckCircle2 } from 'lucide-react';

export const PortalRequests: React.FC = () => {
  const [showForm, setShowForm] = useState(false);
  const [category, setCategory] = useState('Plumbing');
  const [desc, setDesc] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    setTimeout(() => {
      setSubmitted(false);
      setShowForm(false);
      setDesc('');
    }, 1500);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
          Maintenance Requests
        </h2>
        <button
          onClick={() => setShowForm(!showForm)}
          className="flex items-center gap-1 px-3 py-1.5 bg-sky-600 text-white rounded-lg text-xs font-semibold hover:bg-sky-700"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>New Request</span>
        </button>
      </div>

      {showForm && (
        <form onSubmit={handleSubmit} className="bg-white dark:bg-slate-900 rounded-xl p-4 border border-slate-200 dark:border-slate-800 space-y-3 text-xs shadow-sm">
          <h3 className="font-bold text-slate-900 dark:text-slate-100">Report an Issue</h3>

          <div>
            <label className="block text-slate-500 mb-1">Issue Category *</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full p-2 rounded border border-slate-300 dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="Plumbing">Plumbing & Water Leaks</option>
              <option value="Lifts">Lifts & Access</option>
              <option value="Electrical">Lighting & Intercom</option>
              <option value="CommonArea">Gardening & Cleaning</option>
            </select>
          </div>

          <div>
            <label className="block text-slate-500 mb-1">Description *</label>
            <textarea
              rows={3}
              required
              value={desc}
              onChange={(e) => setDesc(e.target.value)}
              placeholder="Describe the issue and location..."
              className="w-full p-2 rounded border border-slate-300 dark:border-slate-700 dark:bg-slate-800"
            />
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-3 py-1.5 text-slate-500 hover:bg-slate-100 rounded"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 bg-sky-600 text-white font-semibold rounded hover:bg-sky-700"
            >
              {submitted ? 'Submitted ✔' : 'Submit Request'}
            </button>
          </div>
        </form>
      )}

      {/* Existing Requests Card List */}
      <div className="space-y-3">
        <div className="bg-white dark:bg-slate-900 rounded-xl p-4 border border-slate-200 dark:border-slate-800 space-y-2 text-xs shadow-sm">
          <div className="flex justify-between items-center">
            <span className="font-bold text-slate-900 dark:text-slate-100">SR-10492: Water Leak in Basement</span>
            <StatusBadge status="triaged" />
          </div>
          <p className="text-slate-600 dark:text-slate-400">
            Water dripping through basement ceiling near visitor parking bay 4.
          </p>
          <div className="text-[11px] text-slate-400">Submitted Today 7:45 AM</div>
        </div>
      </div>
    </div>
  );
};
