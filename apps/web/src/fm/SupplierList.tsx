import React, { useState } from 'react';
import type { UiSupplier } from './types';

interface SupplierListProps {
  suppliers: UiSupplier[];
  onSelectSupplier?: (supplier: UiSupplier) => void;
}

export function SupplierList({ suppliers, onSelectSupplier }: SupplierListProps) {
  const [filterCategory, setFilterCategory] = useState<string>('ALL');
  const [filterCompliance, setFilterCompliance] = useState<string>('ALL');

  const filteredSuppliers = suppliers.filter((sup) => {
    if (filterCategory !== 'ALL' && sup.category !== filterCategory) return false;
    if (filterCompliance !== 'ALL' && sup.complianceStatus !== filterCompliance) return false;
    return true;
  });

  const getComplianceBadge = (status: UiSupplier['complianceStatus'], isAssignable: boolean) => {
    if (!isAssignable || status === 'non_compliant') {
      return (
        <span
          style={{
            background: '#fee2e2',
            color: '#991b1b',
            border: '1px solid #f87171',
            borderRadius: '12px',
            padding: '0.2rem 0.6rem',
            fontSize: '0.75rem',
            fontWeight: 700,
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.25rem',
          }}
        >
          🚫 Non-Compliant (Blocked)
        </span>
      );
    }
    if (status === 'warning') {
      return (
        <span
          style={{
            background: '#fef3c7',
            color: '#92400e',
            border: '1px solid #fcd34d',
            borderRadius: '12px',
            padding: '0.2rem 0.6rem',
            fontSize: '0.75rem',
            fontWeight: 700,
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.25rem',
          }}
        >
          ⚠️ Policy Expiring Soon
        </span>
      );
    }
    return (
      <span
        style={{
          background: '#dcfce7',
          color: '#166534',
          border: '1px solid #86efac',
          borderRadius: '12px',
          padding: '0.2rem 0.6rem',
          fontSize: '0.75rem',
          fontWeight: 700,
          display: 'inline-flex',
          alignItems: 'center',
          gap: '0.25rem',
        }}
      >
        🛡️ Fully Compliant
      </span>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', width: '100%' }}>
      {/* Filters Bar */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1rem',
          background: '#ffffff',
          padding: '0.875rem 1.25rem',
          borderRadius: '8px',
          border: '1px solid #e2e8f0',
        }}
      >
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          <span style={{ fontSize: '0.875rem', color: '#64748b', fontWeight: 500 }}>Category:</span>
          {['ALL', 'Electrical', 'Plumbing', 'HVAC'].map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setFilterCategory(cat)}
              style={{
                padding: '0.35rem 0.75rem',
                borderRadius: '6px',
                border: filterCategory === cat ? '1px solid #0f172a' : '1px solid #e2e8f0',
                background: filterCategory === cat ? '#0f172a' : '#f8fafc',
                color: filterCategory === cat ? '#ffffff' : '#334155',
                fontSize: '0.8125rem',
                fontWeight: filterCategory === cat ? 600 : 500,
                cursor: 'pointer',
              }}
            >
              {cat}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          <span style={{ fontSize: '0.875rem', color: '#64748b', fontWeight: 500 }}>Compliance:</span>
          {[
            { id: 'ALL', label: 'All' },
            { id: 'compliant', label: 'Compliant' },
            { id: 'warning', label: 'Expiring' },
            { id: 'non_compliant', label: 'Blocked' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setFilterCompliance(item.id)}
              style={{
                padding: '0.35rem 0.75rem',
                borderRadius: '6px',
                border: filterCompliance === item.id ? '1px solid #0f172a' : '1px solid #e2e8f0',
                background: filterCompliance === item.id ? '#0f172a' : '#f8fafc',
                color: filterCompliance === item.id ? '#ffffff' : '#334155',
                fontSize: '0.8125rem',
                fontWeight: filterCompliance === item.id ? 600 : 500,
                cursor: 'pointer',
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Suppliers Table */}
      <div
        style={{
          background: '#ffffff',
          borderRadius: '8px',
          border: '1px solid #e2e8f0',
          overflow: 'hidden',
          boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
        }}
      >
        <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.875rem' }}>
          <thead>
            <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569', fontWeight: 600 }}>
              <th style={{ padding: '0.875rem 1rem' }}>Supplier / Contractor</th>
              <th style={{ padding: '0.875rem 1rem' }}>Trade</th>
              <th style={{ padding: '0.875rem 1rem' }}>Compliance Status</th>
              <th style={{ padding: '0.875rem 1rem' }}>Child-Safe (WWC)</th>
              <th style={{ padding: '0.875rem 1rem' }}>Payout Account</th>
              <th style={{ padding: '0.875rem 1rem' }}>Active Policies</th>
            </tr>
          </thead>
          <tbody>
            {filteredSuppliers.map((sup) => (
              <tr
                key={sup.id}
                data-testid={`supplier-row-${sup.id}`}
                onClick={() => onSelectSupplier?.(sup)}
                style={{
                  borderBottom: '1px solid #f1f5f9',
                  cursor: onSelectSupplier ? 'pointer' : 'default',
                  transition: 'background 0.15s ease',
                }}
              >
                <td style={{ padding: '1rem' }}>
                  <div style={{ fontWeight: 600, color: '#0f172a' }}>{sup.tradingName}</div>
                  <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '0.125rem' }}>
                    ABN: {sup.abn} • {sup.phone}
                  </div>
                </td>

                <td style={{ padding: '1rem' }}>
                  <span
                    style={{
                      background: '#f1f5f9',
                      color: '#334155',
                      padding: '0.2rem 0.5rem',
                      borderRadius: '4px',
                      fontSize: '0.75rem',
                      fontWeight: 600,
                    }}
                  >
                    {sup.category}
                  </span>
                </td>

                <td style={{ padding: '1rem' }}>
                  {getComplianceBadge(sup.complianceStatus, sup.isAssignable)}
                </td>

                <td style={{ padding: '1rem' }}>
                  {sup.childSafeVerified ? (
                    <span style={{ color: '#059669', fontWeight: 600, fontSize: '0.8125rem' }}>
                      ✓ Verified WWC
                    </span>
                  ) : (
                    <span style={{ color: '#94a3b8', fontSize: '0.8125rem' }}>Not required</span>
                  )}
                </td>

                <td style={{ padding: '1rem', color: '#475569', fontSize: '0.8125rem', fontFamily: 'monospace' }}>
                  BSB {sup.bsb} {sup.bankAccountMasked}
                </td>

                <td style={{ padding: '1rem' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                    {sup.documents.map((doc) => (
                      <div
                        key={doc.id}
                        style={{
                          fontSize: '0.75rem',
                          color: doc.status === 'expired' ? '#b91c1c' : doc.status === 'expiring_soon' ? '#b45309' : '#15803d',
                        }}
                      >
                        • {doc.title} (exp {doc.expiresAt})
                      </div>
                    ))}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
