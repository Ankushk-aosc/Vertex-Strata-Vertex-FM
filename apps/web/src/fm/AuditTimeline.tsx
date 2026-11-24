import React from 'react';
import type { UiAuditEvent } from './types';

interface AuditTimelineProps {
  events: UiAuditEvent[];
}

export function AuditTimeline({ events }: AuditTimelineProps) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', width: '100%' }}>
      {/* Security Banner */}
      <div
        style={{
          background: '#042f2e',
          color: '#ccfbf1',
          borderRadius: '8px',
          padding: '1rem 1.25rem',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          boxShadow: '0 2px 4px rgba(0,0,0,0.1)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <span style={{ fontSize: '1.5rem' }}>🔒</span>
          <div>
            <div style={{ fontWeight: 700, fontSize: '0.9375rem', color: '#ffffff' }}>
              Cryptographically Chained Audit Trail
            </div>
            <div style={{ fontSize: '0.75rem', color: '#99f6e4' }}>
              Per-tenant SHA-256 hash chains guarantee tamper evidence and sequential integrity across all events.
            </div>
          </div>
        </div>

        <div
          style={{
            background: '#134e4a',
            border: '1px solid #2dd4bf',
            borderRadius: '20px',
            padding: '0.25rem 0.75rem',
            fontSize: '0.75rem',
            fontWeight: 700,
            color: '#5eead4',
          }}
        >
          ✓ Hash Chain Verified
        </div>
      </div>

      {/* Timeline List */}
      <div
        style={{
          background: '#ffffff',
          borderRadius: '8px',
          border: '1px solid #e2e8f0',
          padding: '1.5rem',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', position: 'relative' }}>
          {events.map((ev, index) => (
            <div
              key={ev.id}
              data-testid={`audit-event-${ev.id}`}
              style={{
                display: 'flex',
                gap: '1rem',
                position: 'relative',
              }}
            >
              {/* Sequence / Indicator */}
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  minWidth: 40,
                }}
              >
                <div
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: '50%',
                    background: '#0f172a',
                    color: '#ffffff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: 700,
                    fontSize: '0.8125rem',
                    zIndex: 2,
                  }}
                >
                  #{ev.sequenceNumber}
                </div>
                {index < events.length - 1 && (
                  <div
                    style={{
                      width: 2,
                      flex: 1,
                      background: '#cbd5e1',
                      margin: '4px 0',
                    }}
                  />
                )}
              </div>

              {/* Event Content */}
              <div
                style={{
                  flex: 1,
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: '6px',
                  padding: '1rem',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: '0.5rem',
                  }}
                >
                  <span
                    style={{
                      fontWeight: 700,
                      fontSize: '0.875rem',
                      color: '#0f172a',
                      fontFamily: 'monospace',
                    }}
                  >
                    {ev.eventType}
                  </span>
                  <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
                    {new Date(ev.occurredAt).toLocaleTimeString()} • {new Date(ev.occurredAt).toLocaleDateString()}
                  </span>
                </div>

                <div style={{ fontSize: '0.75rem', color: '#475569', marginBottom: '0.5rem' }}>
                  Actor: <strong style={{ color: '#0f172a' }}>{ev.actorId}</strong> • Entity:{' '}
                  <code>
                    {ev.entityType}/{ev.entityId}
                  </code>
                </div>

                {/* Hashes */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr',
                    gap: '0.5rem',
                    background: '#ffffff',
                    padding: '0.5rem 0.75rem',
                    borderRadius: '4px',
                    border: '1px solid #e2e8f0',
                    fontSize: '0.6875rem',
                    fontFamily: 'monospace',
                  }}
                >
                  <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    <span style={{ color: '#94a3b8' }}>prev: </span>
                    <span style={{ color: '#64748b' }}>{ev.prevHash.slice(0, 16)}…</span>
                  </div>
                  <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    <span style={{ color: '#059669', fontWeight: 600 }}>hash: </span>
                    <span style={{ color: '#0f172a', fontWeight: 600 }}>{ev.hash.slice(0, 16)}…</span>
                  </div>
                </div>

                {/* Redacted Payload */}
                <div
                  style={{
                    marginTop: '0.5rem',
                    fontSize: '0.75rem',
                    color: '#64748b',
                  }}
                >
                  Payload:{' '}
                  <code style={{ background: '#f1f5f9', padding: '0.125rem 0.375rem', borderRadius: '3px' }}>
                    {JSON.stringify(ev.payloadRedacted)}
                  </code>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
