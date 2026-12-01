import React, { useEffect, useState } from 'react';
import { X, Inbox } from 'lucide-react';
import { problemText } from '../../../lib/apiClient';
import { fetchPropertyOptions, type PropertyOption } from '../../../lib/fmApi';
import { type ApiServiceRequest, createServiceRequest } from '../../../lib/fmWorkApi';

interface LogServiceRequestModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Called with the request the API created. */
  onSubmit: (sr: ApiServiceRequest) => void;
}

const CATEGORIES = [
  ['Air Conditioning', 'Air Conditioning / HVAC'],
  ['Plumbing & Leak', 'Plumbing & Water Leak'],
  ['Electrical & Power', 'Electrical & Power Outage'],
  ['Elevator & Access', 'Elevator & Door Access'],
  ['Security Gate', 'Security Gate & Intercom'],
  ['Cleaning & Waste', 'Cleaning & Waste Disposal'],
] as const;

const field =
  'w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#00B5A4]';

/**
 * Staff intake of a service request (POST /fm/service-requests). The API keeps a requester only as a contact record,
 * so a caller's name and phone typed here are added to the description rather than dropped.
 */
export function requestDescription(description: string, requesterName: string, requesterPhone: string): string {
  const who = [requesterName.trim(), requesterPhone.trim()].filter(Boolean).join(', ');
  return who ? `${description.trim()}\n\nReported by: ${who}` : description.trim();
}

export const LogServiceRequestModal: React.FC<LogServiceRequestModalProps> = ({ isOpen, onClose, onSubmit }) => {
  const [properties, setProperties] = useState<PropertyOption[]>([]);
  const [propertyId, setPropertyId] = useState('');
  const [category, setCategory] = useState<string>(CATEGORIES[0][0]);
  const [requesterName, setRequesterName] = useState('');
  const [requesterPhone, setRequesterPhone] = useState('');
  const [description, setDescription] = useState('');
  const [source, setSource] = useState<'staff' | 'email'>('staff');
  const [accessConsent, setAccessConsent] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    fetchPropertyOptions()
      .then((p) => {
        if (!active) return;
        setProperties(p);
        setPropertyId((cur) => cur || p[0]?.id || '');
      })
      .catch((e) => active && setError(problemText(e, 'Properties could not be loaded.')));
    return () => {
      active = false;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const text = requestDescription(description, requesterName, requesterPhone);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!description.trim() || !propertyId) return;
    if (text.length > 4000) {
      setError('The description is too long (4,000 characters at most).');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const created = await createServiceRequest({ propertyId, category, description: text, source, ...(accessConsent ? { accessConsent: { granted: true } } : {}) });
      onSubmit(created);
      setDescription('');
      setRequesterName('');
      setRequesterPhone('');
      setAccessConsent(false);
      onClose();
    } catch (err) {
      setError(problemText(err, 'The service request could not be logged.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#08294A]/60 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="w-full max-w-xl bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden animate-in fade-in zoom-in-95 my-8">
        <div className="px-6 py-4 bg-gradient-to-r from-[#08294A] to-[#0D4775] text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#00B5A4] flex items-center justify-center text-[#08294A] font-bold">
              <Inbox className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white tracking-tight">Raise Service Request</h2>
              <p className="text-[11px] text-[#27C6B8]">Log an issue or maintenance requirement</p>
            </div>
          </div>
          <button onClick={onClose} className="text-white/70 hover:text-white p-1 rounded hover:bg-white/10 transition">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="sr-property" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">Property / Site *</label>
              <select id="sr-property" value={propertyId} onChange={(e) => setPropertyId(e.target.value)} className={field}>
                {properties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                    {p.code ? ` (${p.code})` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="sr-category" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">Issue Category *</label>
              <select id="sr-category" value={category} onChange={(e) => setCategory(e.target.value)} className={field}>
                {CATEGORIES.map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="sr-name" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">Requester Name</label>
              <input id="sr-name" type="text" value={requesterName} onChange={(e) => setRequesterName(e.target.value)} className={field} />
            </div>
            <div>
              <label htmlFor="sr-phone" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">Contact Phone</label>
              <input id="sr-phone" type="tel" value={requesterPhone} onChange={(e) => setRequesterPhone(e.target.value)} className={field} />
            </div>
            <div>
              <label htmlFor="sr-source" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">Intake Channel</label>
              <select id="sr-source" value={source} onChange={(e) => setSource(e.target.value as 'staff' | 'email')} className={field}>
                <option value="staff">Phone Call / Staff</option>
                <option value="email">Email</option>
              </select>
            </div>
          </div>
          <p className="text-[10px] text-slate-500 -mt-2">The requester’s name and phone are added to the description.</p>

          <div>
            <label htmlFor="sr-description" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">Issue Description & Symptoms *</label>
            <textarea
              id="sr-description"
              rows={3}
              value={description}
              maxLength={3800}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Please describe the fault, noise, leak, or condition..."
              className={field}
              required
            />
          </div>

          {/* Access Consent */}
          <div className="flex items-start gap-2.5 p-3 bg-slate-50 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700">
            <input
              type="checkbox"
              id="consent"
              checked={accessConsent}
              onChange={(e) => setAccessConsent(e.target.checked)}
              className="mt-0.5 rounded text-[#00B5A4] focus:ring-[#00B5A4]"
            />
            <label htmlFor="consent" className="text-[11px] text-slate-700 dark:text-slate-300 leading-normal">
              <strong>Entry / Access Consent:</strong> The requester grants permission for technicians and approved contractors to attend the site during normal business hours.
            </label>
          </div>

          {error && (
            <p role="alert" className="p-2.5 rounded-lg border border-red-200 bg-red-50 text-[11px] text-red-700 font-medium">
              {error}
            </p>
          )}

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold"
            >
              Cancel
            </button>
            <button type="submit" disabled={saving} className="px-5 py-2 bg-[#00B5A4] hover:bg-[#008F87] disabled:opacity-50 text-white rounded-lg font-bold shadow-soft transition">
              {saving ? 'Submitting…' : 'Submit Request'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
