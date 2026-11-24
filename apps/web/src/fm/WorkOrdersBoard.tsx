import React, { useState } from 'react';
import type { UiWorkOrder, Priority, WorkOrderState } from './types';

export interface QuoteData {
  supplierName: string;
  supplierId?: string;
  costCents: number;
  quoteReference?: string;
  notes?: string;
  approveAndDispatch?: boolean;
}

interface WorkOrdersBoardProps {
  workOrders: UiWorkOrder[];
  onTransition?: (id: string, nextState: WorkOrderState) => void;
  onUpdateQuote?: (id: string, quote: QuoteData) => void;
  onSelect?: (id: string) => void;
}

const COLUMNS: { state: WorkOrderState; label: string; accent: string }[] = [
  { state: 'draft', label: 'Draft', accent: '#64748b' },
  { state: 'quoted', label: 'Quoting', accent: '#8b5cf6' },
  { state: 'dispatched', label: 'Dispatched', accent: '#0284c7' },
  { state: 'in_progress', label: 'In Progress', accent: '#f59e0b' },
  { state: 'on_hold', label: 'On Hold', accent: '#ea580c' },
  { state: 'completed', label: 'Completed', accent: '#10b981' },
];

const PRESET_CONTRACTORS = [
  { id: 'sup-apex-elevators', name: 'Apex Lift Engineering Pty Ltd' },
  { id: 'sup-swift-plumbing', name: 'Swift Hydraulic Services Pty Ltd' },
  { id: 'sup-cooltech-air', name: 'CoolTech HVAC Solutions' },
  { id: 'sup-fire-safe', name: 'FireSafe Protection NSW' },
];

export function WorkOrdersBoard({ workOrders, onTransition, onUpdateQuote, onSelect }: WorkOrdersBoardProps) {
  const [priorityFilter, setPriorityFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Quotation Modal state
  const [quotingWorkOrder, setQuotingWorkOrder] = useState<UiWorkOrder | null>(null);
  const [quoteSupplier, setQuoteSupplier] = useState<string>(PRESET_CONTRACTORS[0]?.name ?? '');
  const [quoteAmount, setQuoteAmount] = useState<string>('650.00');
  const [quoteRef, setQuoteRef] = useState<string>('QT-2026-001');
  const [quoteNotes, setQuoteNotes] = useState<string>('Includes replacement parts, 2 hours labour, and testing.');

  const filteredOrders = workOrders.filter((wo) => {
    if (priorityFilter !== 'ALL' && wo.priority !== priorityFilter) return false;
    if (
      searchQuery &&
      !wo.title.toLowerCase().includes(searchQuery.toLowerCase()) &&
      !wo.reference.toLowerCase().includes(searchQuery.toLowerCase()) &&
      !wo.locationPath.toLowerCase().includes(searchQuery.toLowerCase())
    ) {
      return false;
    }
    return true;
  });

  const getPriorityStyle = (priority: Priority) => {
    switch (priority) {
      case 'P1':
        return { bg: '#fee2e2', color: '#991b1b', border: '#f87171' };
      case 'P2':
        return { bg: '#ffedd5', color: '#9a3412', border: '#fb923c' };
      case 'P3':
        return { bg: '#e0f2fe', color: '#075985', border: '#38bdf8' };
      case 'P4':
      default:
        return { bg: '#f1f5f9', color: '#475569', border: '#cbd5e1' };
    }
  };

  const handleOpenQuoteModal = (wo: UiWorkOrder) => {
    setQuotingWorkOrder(wo);
    setQuoteSupplier(wo.assignedSupplierName || PRESET_CONTRACTORS[0]?.name || '');
    setQuoteAmount(wo.estimatedCostCents ? (wo.estimatedCostCents / 100).toFixed(2) : '650.00');
    setQuoteRef(`QT-${wo.reference.replace('WO-', '')}`);
    setQuoteNotes('Parts, labour and commissioning per standard rate card.');
  };

  const handleSaveQuote = (approveAndDispatch = false) => {
    if (!quotingWorkOrder) return;
    const costCents = Math.round(parseFloat(quoteAmount || '0') * 100);
    const matchedSupplier = PRESET_CONTRACTORS.find((c) => c.name === quoteSupplier);

    if (onUpdateQuote) {
      onUpdateQuote(quotingWorkOrder.id, {
        supplierName: quoteSupplier,
        supplierId: matchedSupplier?.id,
        costCents,
        quoteReference: quoteRef,
        notes: quoteNotes,
        approveAndDispatch,
      });
    } else if (onTransition) {
      onTransition(quotingWorkOrder.id, approveAndDispatch ? 'dispatched' : 'quoted');
    }

    setQuotingWorkOrder(null);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', width: '100%', position: 'relative' }}>
      {/* Controls Bar */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '1rem',
          alignItems: 'center',
          justifyContent: 'space-between',
          background: '#ffffff',
          padding: '0.875rem 1.25rem',
          borderRadius: '8px',
          border: '1px solid #e2e8f0',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flex: 1, minWidth: 260 }}>
          <input
            type="text"
            placeholder="Search work orders, ref, location..."
            value={searchQuery}
            aria-label="Search work orders"
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{
              padding: '0.5rem 0.75rem',
              borderRadius: '6px',
              border: '1px solid #cbd5e1',
              width: '100%',
              maxWidth: 320,
              fontSize: '0.875rem',
            }}
          />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <span style={{ fontSize: '0.875rem', color: '#64748b', fontWeight: 500 }}>Priority:</span>
          {(['ALL', 'P1', 'P2', 'P3', 'P4'] as const).map((p) => (
            <button
              key={p}
              type="button"
              data-testid={`filter-${p}`}
              onClick={() => setPriorityFilter(p)}
              style={{
                padding: '0.35rem 0.75rem',
                borderRadius: '6px',
                border: priorityFilter === p ? '1px solid #0f172a' : '1px solid #e2e8f0',
                background: priorityFilter === p ? '#0f172a' : '#f8fafc',
                color: priorityFilter === p ? '#ffffff' : '#334155',
                fontSize: '0.8125rem',
                fontWeight: priorityFilter === p ? 600 : 500,
                cursor: 'pointer',
              }}
            >
              {p}
            </button>
          ))}
        </div>
      </div>

      {/* Kanban Board Columns */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))',
          gap: '1rem',
          alignItems: 'start',
          overflowX: 'auto',
          paddingBottom: '0.5rem',
        }}
      >
        {COLUMNS.map((col) => {
          const columnOrders = filteredOrders.filter((wo) => wo.status === col.state);
          return (
            <div
              key={col.state}
              data-testid={`column-${col.state}`}
              style={{
                background: '#f8fafc',
                borderRadius: '8px',
                border: '1px solid #e2e8f0',
                display: 'flex',
                flexDirection: 'column',
                minHeight: 400,
                boxShadow: '0 1px 2px 0 rgba(0, 0, 0, 0.05)',
              }}
            >
              {/* Column Header */}
              <div
                style={{
                  padding: '0.75rem 1rem',
                  borderBottom: `2px solid ${col.accent}`,
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  background: '#ffffff',
                  borderTopLeftRadius: '7px',
                  borderTopRightRadius: '7px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <span
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: '50%',
                      background: col.accent,
                    }}
                  />
                  <span style={{ fontWeight: 600, fontSize: '0.875rem', color: '#1e293b' }}>
                    {col.label}
                  </span>
                </div>
                <span
                  style={{
                    background: '#f1f5f9',
                    color: '#64748b',
                    padding: '0.125rem 0.5rem',
                    borderRadius: '10px',
                    fontSize: '0.75rem',
                    fontWeight: 600,
                  }}
                >
                  {columnOrders.length}
                </span>
              </div>

              {/* Cards List */}
              <div
                style={{
                  padding: '0.75rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.75rem',
                  flex: 1,
                }}
              >
                {columnOrders.length === 0 ? (
                  <div
                    style={{
                      padding: '2rem 1rem',
                      textAlign: 'center',
                      color: '#94a3b8',
                      fontSize: '0.8125rem',
                      fontStyle: 'italic',
                    }}
                  >
                    No work orders
                  </div>
                ) : (
                  columnOrders.map((wo) => {
                    const priStyle = getPriorityStyle(wo.priority);
                    return (
                      <div
                        key={wo.id}
                        data-testid={`card-${wo.id}`}
                        onClick={() => onSelect?.(wo.id)}
                        style={{
                          background: '#ffffff',
                          borderRadius: '6px',
                          border: '1px solid #cbd5e1',
                          padding: '0.875rem',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '0.5rem',
                          boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)',
                          cursor: 'pointer',
                        }}
                      >
                        {/* Header: Ref & Priority */}
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b' }}>
                            {wo.reference}
                          </span>
                          <span
                            style={{
                              background: priStyle.bg,
                              color: priStyle.color,
                              border: `1px solid ${priStyle.border}`,
                              borderRadius: '4px',
                              padding: '0.125rem 0.375rem',
                              fontSize: '0.6875rem',
                              fontWeight: 700,
                            }}
                          >
                            {wo.priority}
                          </span>
                        </div>

                        {/* Title */}
                        <div
                          style={{
                            fontWeight: 600,
                            fontSize: '0.875rem',
                            color: '#0f172a',
                            lineHeight: 1.3,
                          }}
                        >
                          {wo.title}
                        </div>

                        {/* Location */}
                        <div style={{ fontSize: '0.75rem', color: '#64748b', display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                          📍 {wo.locationPath}
                        </div>

                        {/* Supplier Info */}
                        {wo.assignedSupplierName && (
                          <div style={{ fontSize: '0.75rem', color: '#0369a1', fontWeight: 500 }}>
                            🔧 {wo.assignedSupplierName}
                          </div>
                        )}

                        {/* Cost & SLA Indicator */}
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            borderTop: '1px solid #f1f5f9',
                            paddingTop: '0.5rem',
                            marginTop: '0.25rem',
                            fontSize: '0.75rem',
                          }}
                        >
                          <span style={{ color: '#475569', fontWeight: 600 }}>
                            {wo.estimatedCostCents ? `$${(wo.estimatedCostCents / 100).toFixed(2)}` : 'Quote pending'}
                          </span>
                          <span
                            style={{
                              color: wo.slaBreached ? '#b91c1c' : '#059669',
                              fontWeight: 600,
                            }}
                          >
                            {wo.slaBreached ? '⚠️ SLA Breached' : '⏱️ SLA Active'}
                          </span>
                        </div>

                        {/* Transition Buttons */}
                        <div style={{ display: 'flex', gap: '0.375rem', marginTop: '0.25rem', flexWrap: 'wrap' }}>
                          {wo.status === 'draft' && (
                            <>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleOpenQuoteModal(wo);
                                }}
                                style={{
                                  background: '#8b5cf6',
                                  color: '#ffffff',
                                  border: 'none',
                                  borderRadius: '4px',
                                  padding: '0.25rem 0.5rem',
                                  fontSize: '0.6875rem',
                                  fontWeight: 600,
                                  cursor: 'pointer',
                                }}
                              >
                                Request Quote
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onTransition?.(wo.id, 'dispatched');
                                }}
                                style={{
                                  background: '#0284c7',
                                  color: '#ffffff',
                                  border: 'none',
                                  borderRadius: '4px',
                                  padding: '0.25rem 0.5rem',
                                  fontSize: '0.6875rem',
                                  fontWeight: 600,
                                  cursor: 'pointer',
                                }}
                              >
                                Dispatch
                              </button>
                            </>
                          )}

                          {wo.status === 'quoted' && (
                            <>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleOpenQuoteModal(wo);
                                }}
                                style={{
                                  background: '#8b5cf6',
                                  color: '#ffffff',
                                  border: 'none',
                                  borderRadius: '4px',
                                  padding: '0.25rem 0.5rem',
                                  fontSize: '0.6875rem',
                                  fontWeight: 600,
                                  cursor: 'pointer',
                                }}
                              >
                                ✏️ Enter Quote
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onTransition?.(wo.id, 'dispatched');
                                }}
                                style={{
                                  background: '#0284c7',
                                  color: '#ffffff',
                                  border: 'none',
                                  borderRadius: '4px',
                                  padding: '0.25rem 0.5rem',
                                  fontSize: '0.6875rem',
                                  fontWeight: 600,
                                  cursor: 'pointer',
                                }}
                              >
                                Accept & Dispatch
                              </button>
                            </>
                          )}

                          {wo.status === 'dispatched' && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onTransition?.(wo.id, 'in_progress');
                              }}
                              style={{
                                background: '#f59e0b',
                                color: '#ffffff',
                                border: 'none',
                                borderRadius: '4px',
                                padding: '0.25rem 0.5rem',
                                fontSize: '0.6875rem',
                                fontWeight: 600,
                                cursor: 'pointer',
                              }}
                            >
                              Start Work
                            </button>
                          )}

                          {wo.status === 'in_progress' && (
                            <>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onTransition?.(wo.id, 'on_hold');
                                }}
                                style={{
                                  background: '#ea580c',
                                  color: '#ffffff',
                                  border: 'none',
                                  borderRadius: '4px',
                                  padding: '0.25rem 0.5rem',
                                  fontSize: '0.6875rem',
                                  fontWeight: 600,
                                  cursor: 'pointer',
                                }}
                              >
                                Hold
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onTransition?.(wo.id, 'completed');
                                }}
                                style={{
                                  background: '#10b981',
                                  color: '#ffffff',
                                  border: 'none',
                                  borderRadius: '4px',
                                  padding: '0.25rem 0.5rem',
                                  fontSize: '0.6875rem',
                                  fontWeight: 600,
                                  cursor: 'pointer',
                                }}
                              >
                                Complete
                              </button>
                            </>
                          )}

                          {wo.status === 'on_hold' && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onTransition?.(wo.id, 'in_progress');
                              }}
                              style={{
                                background: '#f59e0b',
                                color: '#ffffff',
                                border: 'none',
                                borderRadius: '4px',
                                padding: '0.25rem 0.5rem',
                                fontSize: '0.6875rem',
                                fontWeight: 600,
                                cursor: 'pointer',
                              }}
                            >
                              Resume
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Quotation Entry Modal Dialog */}
      {quotingWorkOrder && (
        <div
          data-testid="quotation-modal"
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.65)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '1rem',
          }}
          onClick={() => setQuotingWorkOrder(null)}
        >
          <div
            style={{
              background: '#ffffff',
              borderRadius: '12px',
              maxWidth: 540,
              width: '100%',
              padding: '1.75rem',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.2)',
              display: 'flex',
              flexDirection: 'column',
              gap: '1.25rem',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <span
                  style={{
                    background: '#ede9fe',
                    color: '#6d28d9',
                    padding: '0.2rem 0.5rem',
                    borderRadius: '4px',
                    fontSize: '0.75rem',
                    fontWeight: 700,
                  }}
                >
                  Quotation & Contractor Assignment
                </span>
                <h3 style={{ margin: '0.5rem 0 0.25rem 0', fontSize: '1.2rem', color: '#0f172a' }}>
                  {quotingWorkOrder.reference}
                </h3>
                <p style={{ margin: 0, fontSize: '0.875rem', color: '#64748b' }}>
                  {quotingWorkOrder.title}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setQuotingWorkOrder(null)}
                style={{
                  background: 'transparent',
                  border: 'none',
                  fontSize: '1.25rem',
                  color: '#94a3b8',
                  cursor: 'pointer',
                }}
              >
                ✕
              </button>
            </div>

            {/* Form Fields */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, color: '#334155', marginBottom: '0.375rem' }}>
                  Contractor / Supplier
                </label>
                <select
                  value={quoteSupplier}
                  onChange={(e) => setQuoteSupplier(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '0.5rem 0.75rem',
                    borderRadius: '6px',
                    border: '1px solid #cbd5e1',
                    fontSize: '0.875rem',
                  }}
                >
                  {PRESET_CONTRACTORS.map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, color: '#334155', marginBottom: '0.375rem' }}>
                    Quoted Amount ($ AUD) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="0.00"
                    value={quoteAmount}
                    onChange={(e) => setQuoteAmount(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '0.5rem 0.75rem',
                      borderRadius: '6px',
                      border: '1px solid #cbd5e1',
                      fontSize: '0.875rem',
                      fontWeight: 600,
                    }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, color: '#334155', marginBottom: '0.375rem' }}>
                    Quote Reference No.
                  </label>
                  <input
                    type="text"
                    value={quoteRef}
                    onChange={(e) => setQuoteRef(e.target.value)}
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

              <div>
                <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, color: '#334155', marginBottom: '0.375rem' }}>
                  Quote Scope & Terms
                </label>
                <textarea
                  rows={3}
                  value={quoteNotes}
                  onChange={(e) => setQuoteNotes(e.target.value)}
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
            </div>

            {/* Modal Actions */}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem' }}>
              <button
                type="button"
                onClick={() => setQuotingWorkOrder(null)}
                style={{
                  background: '#f1f5f9',
                  color: '#475569',
                  border: '1px solid #cbd5e1',
                  borderRadius: '6px',
                  padding: '0.5rem 1rem',
                  fontSize: '0.875rem',
                  fontWeight: 500,
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={() => handleSaveQuote(false)}
                style={{
                  background: '#8b5cf6',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '6px',
                  padding: '0.5rem 1rem',
                  fontSize: '0.875rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Save Quote (Keep in Quoting)
              </button>

              <button
                type="button"
                onClick={() => handleSaveQuote(true)}
                style={{
                  background: '#0284c7',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '6px',
                  padding: '0.5rem 1.25rem',
                  fontSize: '0.875rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                ✓ Approve & Dispatch
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
