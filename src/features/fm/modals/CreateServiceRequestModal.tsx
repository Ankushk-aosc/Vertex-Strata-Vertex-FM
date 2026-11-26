import React, { useState } from 'react';
import { X, Inbox, Camera, CheckSquare, UploadCloud, AlertCircle } from 'lucide-react';
import { ServiceRequest } from '../../../types/fm';
import { mockProperties } from '../../../lib/mockData';

interface CreateServiceRequestModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (sr: Partial<ServiceRequest>) => void;
}

export const CreateServiceRequestModal: React.FC<CreateServiceRequestModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
}) => {
  const [propertyId, setPropertyId] = useState(mockProperties[0]?.id || '');
  const [category, setCategory] = useState('Air Conditioning');
  const [requesterName, setRequesterName] = useState('Elena Rostova');
  const [requesterPhone, setRequesterPhone] = useState('0412 889 900');
  const [description, setDescription] = useState('');
  const [source, setSource] = useState<'resident_portal' | 'phone' | 'email' | 'iot_sensor'>('resident_portal');
  const [accessConsent, setAccessConsent] = useState(true);

  if (!isOpen) return null;

  const selectedProperty = mockProperties.find((p) => p.id === propertyId);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!description.trim()) return;

    const newSR: Partial<ServiceRequest> = {
      id: `sr-${Date.now().toString().slice(-4)}`,
      number: `SR-${Math.floor(100 + Math.random() * 900)}`,
      propertyId,
      propertyName: selectedProperty?.name || 'Managed Site',
      category,
      description,
      requesterName,
      requesterPhone,
      source,
      status: 'new',
      createdDate: new Date().toISOString(),
    };

    onSubmit(newSR);
    onClose();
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
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Property / Site *
              </label>
              <select
                value={propertyId}
                onChange={(e) => setPropertyId(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#00B5A4]"
              >
                {mockProperties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.code})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Issue Category *
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#00B5A4]"
              >
                <option value="Air Conditioning">Air Conditioning / HVAC</option>
                <option value="Plumbing & Leak">Plumbing & Water Leak</option>
                <option value="Electrical & Power">Electrical & Power Outage</option>
                <option value="Elevator & Access">Elevator & Door Access</option>
                <option value="Security Gate">Security Gate & Intercom</option>
                <option value="Cleaning & Waste">Cleaning & Waste Disposal</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Requester Name *
              </label>
              <input
                type="text"
                value={requesterName}
                onChange={(e) => setRequesterName(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#00B5A4]"
                required
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Contact Phone *
              </label>
              <input
                type="tel"
                value={requesterPhone}
                onChange={(e) => setRequesterPhone(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#00B5A4]"
                required
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Intake Channel
              </label>
              <select
                value={source}
                onChange={(e) => setSource(e.target.value as any)}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              >
                <option value="resident_portal">Resident Portal</option>
                <option value="phone">Phone Call</option>
                <option value="email">Email</option>
                <option value="iot_sensor">IoT Sensor Alert</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Issue Description & Symptoms *
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Please describe the fault, noise, leak, or condition..."
              className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#00B5A4]"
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

          {/* Simulated Photo Upload Area */}
          <div className="border-2 border-dashed border-slate-200 dark:border-slate-700 rounded-xl p-4 text-center hover:border-[#00B5A4] transition cursor-pointer bg-slate-50/50 dark:bg-slate-800/30">
            <UploadCloud className="w-6 h-6 text-[#00B5A4] mx-auto mb-1" />
            <div className="font-semibold text-slate-700 dark:text-slate-300 text-[11px]">Attach photo evidence (Optional)</div>
            <div className="text-[10px] text-slate-400">PNG, JPG, HEIC up to 5MB</div>
          </div>

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 bg-[#00B5A4] hover:bg-[#008F87] text-white rounded-lg font-bold shadow-soft transition"
            >
              Submit Request
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
