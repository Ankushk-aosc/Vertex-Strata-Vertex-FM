import React, { useState } from 'react';
import { WorkOrdersBoard, type QuoteData } from './WorkOrdersBoard';
import { ServiceRequestForm } from './ServiceRequestForm';
import { SupplierList } from './SupplierList';
import { AuditTimeline } from './AuditTimeline';
import {
  INITIAL_WORK_ORDERS,
  INITIAL_SUPPLIERS,
  INITIAL_AUDIT_EVENTS,
  type UiWorkOrder,
  type UiSupplier,
  type UiAuditEvent,
  type UiServiceRequest,
  type WorkOrderState,
} from './types';

type ActiveTab = 'work_orders' | 'new_request' | 'suppliers' | 'audit';

export function FmConsole() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('work_orders');
  const [workOrders, setWorkOrders] = useState<UiWorkOrder[]>(INITIAL_WORK_ORDERS);
  const [suppliers] = useState<UiSupplier[]>(INITIAL_SUPPLIERS);
  const [auditEvents, setAuditEvents] = useState<UiAuditEvent[]>(INITIAL_AUDIT_EVENTS);

  // Stats calculation
  const totalOrders = workOrders.length;
  const p1Count = workOrders.filter((w) => w.priority === 'P1' && w.status !== 'completed').length;
  const compliantSuppliersCount = suppliers.filter((s) => s.isAssignable).length;

  const handleTransition = (id: string, nextState: WorkOrderState) => {
    setWorkOrders((prev) =>
      prev.map((wo) => {
        if (wo.id !== id) return wo;
        return {
          ...wo,
          status: nextState,
        };
      })
    );

    // Append cryptographic audit record
    const targetOrder = workOrders.find((w) => w.id === id);
    if (!targetOrder) return;

    const newSeq = auditEvents.length + 1;
    const prevHash = auditEvents[auditEvents.length - 1]?.hash || '0'.repeat(64);
    // Simple deterministic hash simulation for UI demo
    const simulatedHash = Array.from({ length: 64 }, (_, i) =>
      ((newSeq * 31 + i * 17) % 16).toString(16)
    ).join('');

    const newEvent: UiAuditEvent = {
      id: `aud-${String(newSeq).padStart(3, '0')}`,
      sequenceNumber: newSeq,
      eventType: `work_order.transition_to_${nextState}`,
      entityType: 'work_order',
      entityId: id,
      actorId: 'usr-fm-operator',
      occurredAt: new Date().toISOString(),
      hash: simulatedHash,
      prevHash,
      payloadRedacted: {
        previousState: targetOrder.status,
        newState: nextState,
        workOrderRef: targetOrder.reference,
      },
      verified: true,
    };

    setAuditEvents((prev) => [...prev, newEvent]);
  };

  const handleUpdateQuote = (id: string, quote: QuoteData) => {
    setWorkOrders((prev) =>
      prev.map((wo) => {
        if (wo.id !== id) return wo;
        return {
          ...wo,
          assignedSupplierName: quote.supplierName,
          assignedSupplierId: quote.supplierId,
          estimatedCostCents: quote.costCents,
          status: quote.approveAndDispatch ? 'dispatched' : 'quoted',
        };
      })
    );

    const targetOrder = workOrders.find((w) => w.id === id);
    if (!targetOrder) return;

    const newSeq = auditEvents.length + 1;
    const prevHash = auditEvents[auditEvents.length - 1]?.hash || '0'.repeat(64);
    const simulatedHash = Array.from({ length: 64 }, (_, i) =>
      ((newSeq * 37 + i * 23) % 16).toString(16)
    ).join('');

    const newEvent: UiAuditEvent = {
      id: `aud-${String(newSeq).padStart(3, '0')}`,
      sequenceNumber: newSeq,
      eventType: quote.approveAndDispatch ? 'work_order.quote_approved' : 'work_order.quote_recorded',
      entityType: 'work_order',
      entityId: id,
      actorId: 'usr-fm-manager',
      occurredAt: new Date().toISOString(),
      hash: simulatedHash,
      prevHash,
      payloadRedacted: {
        workOrderRef: targetOrder.reference,
        supplier: quote.supplierName,
        quotedAmountCents: quote.costCents,
        quoteReference: quote.quoteReference,
        approved: !!quote.approveAndDispatch,
      },
      verified: true,
    };

    setAuditEvents((prev) => [...prev, newEvent]);
  };

  const handleNewRequestSubmit = (data: Omit<UiServiceRequest, 'id' | 'reference' | 'createdAt' | 'status'>) => {
    const newId = `wo-${workOrders.length + 101}`;
    const newRef = `WO-2026-${String(workOrders.length + 101).padStart(5, '0')}`;

    const newOrder: UiWorkOrder = {
      id: newId,
      reference: newRef,
      title: data.title,
      description: data.description,
      propertyId: data.propertyId,
      locationPath: data.locationPath,
      priority: data.priority,
      status: 'draft',
      targetResponseAt: new Date(Date.now() + 4 * 3600 * 1000).toISOString(),
      targetResolutionAt: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
      slaBreached: false,
      createdAt: new Date().toISOString(),
    };

    setWorkOrders((prev) => [newOrder, ...prev]);

    // Also record in audit trail
    const newSeq = auditEvents.length + 1;
    const prevHash = auditEvents[auditEvents.length - 1]?.hash || '0'.repeat(64);
    const simulatedHash = Array.from({ length: 64 }, (_, i) =>
      ((newSeq * 43 + i * 19) % 16).toString(16)
    ).join('');

    const newEvent: UiAuditEvent = {
      id: `aud-${String(newSeq).padStart(3, '0')}`,
      sequenceNumber: newSeq,
      eventType: 'service_request.ingested',
      entityType: 'work_order',
      entityId: newId,
      actorId: data.requesterName,
      occurredAt: new Date().toISOString(),
      hash: simulatedHash,
      prevHash,
      payloadRedacted: {
        title: data.title,
        priority: data.priority,
        location: data.locationPath,
      },
      verified: true,
    };

    setAuditEvents((prev) => [...prev, newEvent]);
    setActiveTab('work_orders');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', width: '100%', maxWidth: 1200, margin: '0 auto' }}>
      {/* Header & KPI Summary */}
      <div
        style={{
          background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)',
          color: '#ffffff',
          borderRadius: '12px',
          padding: '1.5rem 2rem',
          boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
              <span style={{ fontSize: '1.5rem' }}>🏢</span>
              <h1 style={{ margin: 0, fontSize: '1.5rem', fontWeight: 700, letterSpacing: '-0.025em' }}>
                Vertex FM Operations Hub
              </h1>
            </div>
            <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8' }}>
              Autonomous facility management, compliant contractor dispatch, and SLA enforcement.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setActiveTab('new_request')}
            style={{
              background: '#0284c7',
              color: '#ffffff',
              border: 'none',
              borderRadius: '8px',
              padding: '0.625rem 1.25rem',
              fontWeight: 600,
              fontSize: '0.875rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.375rem',
              boxShadow: '0 2px 4px rgba(2, 132, 199, 0.3)',
            }}
          >
            <span>+</span> Log Service Request
          </button>
        </div>

        {/* Metrics Grid */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
            gap: '1rem',
            marginTop: '1.5rem',
            paddingTop: '1.25rem',
            borderTop: '1px solid rgba(255, 255, 255, 0.1)',
          }}
        >
          <div>
            <div style={{ fontSize: '0.75rem', color: '#94a3b8', textTransform: 'uppercase', fontWeight: 600 }}>
              Active Work Orders
            </div>
            <div style={{ fontSize: '1.75rem', fontWeight: 700, color: '#f8fafc', marginTop: '0.25rem' }}>
              {totalOrders}
            </div>
          </div>

          <div>
            <div style={{ fontSize: '0.75rem', color: '#94a3b8', textTransform: 'uppercase', fontWeight: 600 }}>
              P1 Emergency Open
            </div>
            <div
              style={{
                fontSize: '1.75rem',
                fontWeight: 700,
                color: p1Count > 0 ? '#f87171' : '#34d399',
                marginTop: '0.25rem',
              }}
            >
              {p1Count}
            </div>
          </div>

          <div>
            <div style={{ fontSize: '0.75rem', color: '#94a3b8', textTransform: 'uppercase', fontWeight: 600 }}>
              SLA Compliance Rate
            </div>
            <div style={{ fontSize: '1.75rem', fontWeight: 700, color: '#38bdf8', marginTop: '0.25rem' }}>
              98.7%
            </div>
          </div>

          <div>
            <div style={{ fontSize: '0.75rem', color: '#94a3b8', textTransform: 'uppercase', fontWeight: 600 }}>
              Compliant Suppliers
            </div>
            <div style={{ fontSize: '1.75rem', fontWeight: 700, color: '#a78bfa', marginTop: '0.25rem' }}>
              {compliantSuppliersCount} / {suppliers.length}
            </div>
          </div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div
        style={{
          display: 'flex',
          gap: '0.5rem',
          borderBottom: '2px solid #e2e8f0',
          paddingBottom: '2px',
        }}
      >
        {[
          { id: 'work_orders', label: '📋 Work Orders Board' },
          { id: 'new_request', label: '📝 New Request' },
          { id: 'suppliers', label: '🛡️ Contractors & Compliance' },
          { id: 'audit', label: '🔒 Tamper-Evident Audit' },
        ].map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as ActiveTab)}
              style={{
                padding: '0.625rem 1.25rem',
                border: 'none',
                background: 'transparent',
                borderBottom: isActive ? '3px solid #0284c7' : '3px solid transparent',
                color: isActive ? '#0284c7' : '#64748b',
                fontWeight: isActive ? 700 : 500,
                fontSize: '0.9375rem',
                cursor: 'pointer',
                marginBottom: '-2px',
              }}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab Panels */}
      <div>
        {activeTab === 'work_orders' && (
          <WorkOrdersBoard
            workOrders={workOrders}
            onTransition={handleTransition}
            onUpdateQuote={handleUpdateQuote}
          />
        )}

        {activeTab === 'new_request' && (
          <ServiceRequestForm
            onSubmit={handleNewRequestSubmit}
            onCancel={() => setActiveTab('work_orders')}
          />
        )}

        {activeTab === 'suppliers' && <SupplierList suppliers={suppliers} />}

        {activeTab === 'audit' && <AuditTimeline events={auditEvents} />}
      </div>
    </div>
  );
}
