import React, { useState } from 'react';
import type { UiServiceRequest, Priority } from './types';

interface ServiceRequestFormProps {
  onSubmit: (request: Omit<UiServiceRequest, 'id' | 'reference' | 'createdAt' | 'status'>) => void;
  onCancel?: () => void;
}

const CATEGORIES = ['Plumbing', 'Electrical', 'HVAC', 'Fire', 'Lifts', 'General'] as const;

const PROPERTIES = [
  { id: 'prop-horizon-tower', name: 'Horizon Towers (SP52044)' },
  { id: 'prop-docklands-plaza', name: 'Docklands Commercial Plaza (P-992)' },
  { id: 'prop-surry-hills', name: 'Surry Hills Lofts (SP8812)' },
];

const LOCATIONS = [
  'horizon.tower_a.ground.lobby',
  'horizon.tower_a.ground.lift1',
  'horizon.tower_a.lvl14.plant_room',
  'horizon.basement_1.car_park',
  'horizon.basement_2.sump_room',
  'docklands.commercial.lvl14.fcu2',
  'docklands.podium.retail',
];

export function ServiceRequestForm({ onSubmit, onCancel }: ServiceRequestFormProps) {
  const [propertyId, setPropertyId] = useState<string>(PROPERTIES[0]?.id ?? '');
  const [locationPath, setLocationPath] = useState<string>(LOCATIONS[0] ?? '');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<Priority>('P3');
  const [category, setCategory] = useState<typeof CATEGORIES[number]>('Plumbing');
  const [requesterName, setRequesterName] = useState('Sarah Jenkins (Strata Committee)');
  const [requesterContact, setRequesterContact] = useState('sarah.j@horizonowners.com.au');
  const [submitted, setSubmitted] = useState(false);

  const getSlaEstimate = (p: Priority) => {
    switch (p) {
      case 'P1':
        return { response: '4 business hours', resolution: '4 business hours', class: 'Emergency' };
      case 'P2':
        return { response: '4 business hours', resolution: '24 business hours', class: 'Urgent' };
      case 'P3':
        return { response: '8 business hours', resolution: '72 business hours', class: 'Routine' };
      case 'P4':
        return { response: '24 business hours', resolution: '10 business days', class: 'Low / Discretionary' };
    }
  };

  const sla = getSlaEstimate(priority);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !description.trim()) return;

    onSubmit({
      propertyId: propertyId || 'prop-horizon-tower',
      locationPath: locationPath || 'horizon.tower_a.ground.lobby',
      requesterName,
      requesterContact,
      title: title.trim(),
      description: description.trim(),
      priority,
      category,
    });

    setSubmitted(true);
  };

  if (submitted) {
    return (
      <div
        data-testid="request-submitted-success"
        style={{
          background: '#ecfdf5',
          border: '1px solid #6ee7b7',
          borderRadius: '8px',
          padding: '2rem',
          textAlign: 'center',
          maxWidth: 600,
          margin: '0 auto',
        }}
      >
        <div style={{ fontSize: '2rem', marginBottom: '0.5rem' }}>✅</div>
        <h3 style={{ margin: '0 0 0.5rem 0', color: '#065f46', fontSize: '1.25rem' }}>
          Service Request Submitted Successfully
        </h3>
        <p style={{ color: '#047857', fontSize: '0.875rem', marginBottom: '1.5rem' }}>
          Your request has been ingested into the triage queue. The FM team has been notified and SLA tracking is active.
        </p>
        <button
          type="button"
          onClick={() => {
            setTitle('');
            setDescription('');
            setSubmitted(false);
          }}
          style={{
            background: '#059669',
            color: '#ffffff',
            border: 'none',
            borderRadius: '6px',
            padding: '0.5rem 1rem',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          Submit Another Request
        </button>
      </div>
    );
  }

  return (
    <form
      data-testid="service-request-form"
      onSubmit={handleSubmit}
      style={{
        background: '#ffffff',
        border: '1px solid #e2e8f0',
        borderRadius: '8px',
        padding: '1.75rem',
        maxWidth: 720,
        margin: '0 auto',
        display: 'flex',
        flexDirection: 'column',
        gap: '1.25rem',
        boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
      }}
    >
      <div>
        <h2 style={{ margin: '0 0 0.25rem 0', fontSize: '1.25rem', color: '#0f172a' }}>
          Log Facility Service Request
        </h2>
        <p style={{ margin: 0, fontSize: '0.875rem', color: '#64748b' }}>
          Direct intake for Strata lot owners, tenants, and facilities managers.
        </p>
      </div>

      {/* Property & Location */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
        <div>
          <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, color: '#334155', marginBottom: '0.375rem' }}>
            Property Scheme
          </label>
          <select
            value={propertyId}
            onChange={(e) => setPropertyId(e.target.value)}
            style={{
              width: '100%',
              padding: '0.5rem 0.75rem',
              borderRadius: '6px',
              border: '1px solid #cbd5e1',
              fontSize: '0.875rem',
            }}
          >
            {PROPERTIES.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, color: '#334155', marginBottom: '0.375rem' }}>
            Hierarchy Location Path
          </label>
          <select
            value={locationPath}
            onChange={(e) => setLocationPath(e.target.value)}
            style={{
              width: '100%',
              padding: '0.5rem 0.75rem',
              borderRadius: '6px',
              border: '1px solid #cbd5e1',
              fontSize: '0.875rem',
            }}
          >
            {LOCATIONS.map((loc) => (
              <option key={loc} value={loc}>
                {loc}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Title */}
      <div>
        <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, color: '#334155', marginBottom: '0.375rem' }}>
          Issue Summary / Title *
        </label>
        <input
          type="text"
          required
          placeholder="e.g. Broken exhaust fan in Basement B1"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          style={{
            width: '100%',
            padding: '0.5rem 0.75rem',
            borderRadius: '6px',
            border: '1px solid #cbd5e1',
            fontSize: '0.875rem',
          }}
        />
      </div>

      {/* Category & Priority */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
        <div>
          <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, color: '#334155', marginBottom: '0.375rem' }}>
            Trade Category
          </label>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as typeof CATEGORIES[number])}
            style={{
              width: '100%',
              padding: '0.5rem 0.75rem',
              borderRadius: '6px',
              border: '1px solid #cbd5e1',
              fontSize: '0.875rem',
            }}
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, color: '#334155', marginBottom: '0.375rem' }}>
            Urgency / Priority
          </label>
          <select
            value={priority}
            onChange={(e) => setPriority(e.target.value as Priority)}
            style={{
              width: '100%',
              padding: '0.5rem 0.75rem',
              borderRadius: '6px',
              border: '1px solid #cbd5e1',
              fontSize: '0.875rem',
              fontWeight: 600,
            }}
          >
            <option value="P1">P1 — Emergency (Health & Safety hazard)</option>
            <option value="P2">P2 — Urgent (Major operational disruption)</option>
            <option value="P3">P3 — Routine (Standard scheduled maintenance)</option>
            <option value="P4">P4 — Low (Cosmetic or minor)</option>
          </select>
        </div>
      </div>

      {/* Live SLA Matrix Preview */}
      <div
        style={{
          background: '#f8fafc',
          border: '1px solid #e2e8f0',
          borderRadius: '6px',
          padding: '0.75rem 1rem',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontSize: '0.8125rem',
        }}
      >
        <div>
          <span style={{ fontWeight: 600, color: '#1e293b' }}>Calculated SLA Target: </span>
          <span style={{ color: '#0369a1', fontWeight: 500 }}>
            Response within {sla.response} • Resolution within {sla.resolution}
          </span>
        </div>
        <span
          style={{
            background: priority === 'P1' ? '#fee2e2' : priority === 'P2' ? '#ffedd5' : '#e0f2fe',
            color: priority === 'P1' ? '#991b1b' : priority === 'P2' ? '#9a3412' : '#0369a1',
            padding: '0.2rem 0.5rem',
            borderRadius: '4px',
            fontWeight: 700,
            fontSize: '0.75rem',
          }}
        >
          {sla.class}
        </span>
      </div>

      {/* Detailed Description */}
      <div>
        <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, color: '#334155', marginBottom: '0.375rem' }}>
          Detailed Description *
        </label>
        <textarea
          required
          rows={3}
          placeholder="Provide specific details about the issue, symptoms, exact location within the unit or common area..."
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          style={{
            width: '100%',
            padding: '0.5rem 0.75rem',
            borderRadius: '6px',
            border: '1px solid #cbd5e1',
            fontSize: '0.875rem',
            fontFamily: 'inherit',
          }}
        />
      </div>

      {/* Requester Contact */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
        <div>
          <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, color: '#334155', marginBottom: '0.375rem' }}>
            Requester Name
          </label>
          <input
            type="text"
            value={requesterName}
            onChange={(e) => setRequesterName(e.target.value)}
            style={{
              width: '100%',
              padding: '0.5rem 0.75rem',
              borderRadius: '6px',
              border: '1px solid #cbd5e1',
              fontSize: '0.875rem',
            }}
          />
        </div>

        <div>
          <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, color: '#334155', marginBottom: '0.375rem' }}>
            Contact Email / Phone
          </label>
          <input
            type="text"
            value={requesterContact}
            onChange={(e) => setRequesterContact(e.target.value)}
            style={{
              width: '100%',
              padding: '0.5rem 0.75rem',
              borderRadius: '6px',
              border: '1px solid #cbd5e1',
              fontSize: '0.875rem',
            }}
          />
        </div>
      </div>

      {/* Action Buttons */}
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem' }}>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            style={{
              background: '#f1f5f9',
              color: '#475569',
              border: '1px solid #cbd5e1',
              borderRadius: '6px',
              padding: '0.5rem 1rem',
              fontWeight: 500,
              cursor: 'pointer',
            }}
          >
            Cancel
          </button>
        )}
        <button
          type="submit"
          style={{
            background: '#0f172a',
            color: '#ffffff',
            border: 'none',
            borderRadius: '6px',
            padding: '0.5rem 1.25rem',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          Submit Service Request
        </button>
      </div>
    </form>
  );
}
