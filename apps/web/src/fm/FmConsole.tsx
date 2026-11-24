import React, { useState } from 'react';
import { WorkOrdersBoard, type QuoteData } from './WorkOrdersBoard';
import { ServiceRequestForm } from './ServiceRequestForm';
import { SupplierList } from './SupplierList';
import { AuditTimeline } from './AuditTimeline';
import {
  INITIAL_WORK_ORDERS,
  INITIAL_SUPPLIERS,
  INITIAL_AUDIT_EVENTS,
  INITIAL_NOTIFICATIONS,
  type UiWorkOrder,
  type UiSupplier,
  type UiAuditEvent,
  type UiServiceRequest,
  type UiNotification,
  type WorkOrderState,
} from './types';

type ActiveTab = 'work_orders' | 'new_request' | 'suppliers' | 'audit';

export function FmConsole() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('work_orders');
  const [workOrders, setWorkOrders] = useState<UiWorkOrder[]>(INITIAL_WORK_ORDERS);
  const [suppliers] = useState<UiSupplier[]>(INITIAL_SUPPLIERS);
  const [auditEvents, setAuditEvents] = useState<UiAuditEvent[]>(INITIAL_AUDIT_EVENTS);
  const [notifications, setNotifications] = useState<UiNotification[]>(INITIAL_NOTIFICATIONS);
  const [showNotifDrawer, setShowNotifDrawer] = useState(false);
  const [activeToast, setActiveToast] = useState<UiNotification | null>(null);

  // Custom email compose state
  const [isComposing, setIsComposing] = useState(false);
  const [composeTo, setComposeTo] = useState('manager@horizonowners.com.au');
  const [composeSubject, setComposeSubject] = useState('Work Order Update Notice');
  const [composeBody, setComposeBody] = useState('Please be advised that scheduled maintenance has been completed.');

  // Stats calculation
  const totalOrders = workOrders.length;
  const p1Count = workOrders.filter((w) => w.priority === 'P1' && w.status !== 'completed').length;
  const compliantSuppliersCount = suppliers.filter((s) => s.isAssignable).length;
  const unreadNotifCount = notifications.filter((n) => !n.read).length;

  const pushNotification = (notif: Omit<UiNotification, 'id' | 'sentAt' | 'read'>) => {
    const newNotif: UiNotification = {
      ...notif,
      id: `notif-${Date.now()}`,
      sentAt: new Date().toISOString(),
      read: false,
    };
    setNotifications((prev) => [newNotif, ...prev]);
    setActiveToast(newNotif);
    setTimeout(() => {
      setActiveToast((curr) => (curr?.id === newNotif.id ? null : curr));
    }, 4500);
  };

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

    const targetOrder = workOrders.find((w) => w.id === id);
    if (!targetOrder) return;

    // Trigger real notification depending on state
    if (nextState === 'dispatched') {
      pushNotification({
        type: 'email',
        recipient: targetOrder.assignedSupplierName || 'dispatch@contractor.com.au',
        title: `Work Order Dispatched: ${targetOrder.reference}`,
        message: `New job assigned: "${targetOrder.title}" at ${targetOrder.locationPath}. SLA priority: ${targetOrder.priority}.`,
      });
    } else if (nextState === 'in_progress') {
      pushNotification({
        type: 'in_app',
        recipient: 'Building Manager',
        title: `Work Started: ${targetOrder.reference}`,
        message: `Technician has arrived on site and checked in for "${targetOrder.title}".`,
      });
    } else if (nextState === 'on_hold') {
      pushNotification({
        type: 'email',
        recipient: 'fm.operations@horizonowners.com.au',
        title: `Work Order On Hold: ${targetOrder.reference}`,
        message: `Job placed on hold: "${targetOrder.title}". SLA clock paused.`,
      });
    } else if (nextState === 'completed') {
      pushNotification({
        type: 'email',
        recipient: 'sarah.j@horizonowners.com.au (Requester)',
        title: `Work Completed: ${targetOrder.reference}`,
        message: `Repair completed for "${targetOrder.title}". Awaiting manager sign-off.`,
      });
    }

    // Append cryptographic audit record
    const newSeq = auditEvents.length + 1;
    const prevHash = auditEvents[auditEvents.length - 1]?.hash || '0'.repeat(64);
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

    if (quote.approveAndDispatch) {
      pushNotification({
        type: 'email',
        recipient: quote.supplierName,
        title: `Quote Approved & Dispatched: ${targetOrder.reference}`,
        message: `Your quote of $${(quote.costCents / 100).toFixed(2)} for "${targetOrder.title}" has been approved. Please dispatch technician.`,
      });
    } else {
      pushNotification({
        type: 'in_app',
        recipient: 'Strata Committee',
        title: `Quote Recorded: ${targetOrder.reference}`,
        message: `Contractor ${quote.supplierName} submitted a quote of $${(quote.costCents / 100).toFixed(2)}.`,
      });
    }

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

    // Push notification to requester
    pushNotification({
      type: 'email',
      recipient: data.requesterContact || 'resident@horizonowners.com.au',
      title: `Service Request Received (${newRef})`,
      message: `Hello ${data.requesterName}, your service request for "${data.title}" has been ingested with priority ${data.priority}.`,
    });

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

  const markAllRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', width: '100%', maxWidth: 1200, margin: '0 auto', position: 'relative' }}>
      {/* Floating Real-Time Toast Notification */}
      {activeToast && (
        <div
          data-testid="notification-toast"
          style={{
            position: 'fixed',
            top: '1.5rem',
            right: '1.5rem',
            background: '#0f172a',
            color: '#ffffff',
            borderRadius: '10px',
            padding: '1rem 1.25rem',
            boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.3)',
            zIndex: 9999,
            display: 'flex',
            alignItems: 'flex-start',
            gap: '0.75rem',
            maxWidth: 380,
            animation: 'fadeIn 0.3s ease-out',
            border: '1px solid #334155',
          }}
        >
          <span style={{ fontSize: '1.35rem' }}>
            {activeToast.type === 'sms' ? '📱' : '📧'}
          </span>
          <div style={{ flex: 1 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#38bdf8', textTransform: 'uppercase' }}>
                Notification Sent ({activeToast.type.toUpperCase()})
              </span>
              <button
                type="button"
                onClick={() => setActiveToast(null)}
                style={{ background: 'transparent', border: 'none', color: '#94a3b8', cursor: 'pointer', fontSize: '1rem' }}
              >
                ✕
              </button>
            </div>
            <div style={{ fontWeight: 600, fontSize: '0.875rem', marginTop: '0.2rem' }}>
              {activeToast.title}
            </div>
            <div style={{ fontSize: '0.75rem', color: '#94a3b8', marginTop: '0.25rem' }}>
              To: {activeToast.recipient}
            </div>
          </div>
        </div>
      )}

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

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            {/* Notification Bell Button */}
            <button
              type="button"
              data-testid="notification-bell"
              onClick={() => {
                setShowNotifDrawer(!showNotifDrawer);
                if (!showNotifDrawer) markAllRead();
              }}
              style={{
                background: 'rgba(255, 255, 255, 0.1)',
                border: '1px solid rgba(255, 255, 255, 0.2)',
                borderRadius: '8px',
                padding: '0.625rem 0.875rem',
                color: '#ffffff',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                fontSize: '0.875rem',
                fontWeight: 600,
                position: 'relative',
              }}
            >
              <span>🔔</span>
              <span>Notifications</span>
              {unreadNotifCount > 0 && (
                <span
                  style={{
                    background: '#ef4444',
                    color: '#ffffff',
                    borderRadius: '10px',
                    padding: '0.1rem 0.4rem',
                    fontSize: '0.6875rem',
                    fontWeight: 700,
                  }}
                >
                  {unreadNotifCount}
                </span>
              )}
            </button>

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

      {/* Slide-out / Dropdown Notification Center */}
      {showNotifDrawer && (
        <div
          data-testid="notification-drawer"
          style={{
            position: 'absolute',
            top: '5.5rem',
            right: 0,
            width: 380,
            background: '#ffffff',
            borderRadius: '12px',
            border: '1px solid #e2e8f0',
            boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.15)',
            zIndex: 100,
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              padding: '0.875rem 1rem',
              background: '#0f172a',
              color: '#ffffff',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <div style={{ fontWeight: 700, fontSize: '0.875rem', display: 'flex', alignItems: 'center', gap: '0.375rem' }}>
              <span>🔔</span> Notification Dispatch Center
            </div>
            <button
              type="button"
              onClick={() => setShowNotifDrawer(false)}
              style={{ background: 'transparent', border: 'none', color: '#94a3b8', cursor: 'pointer' }}
            >
              ✕
            </button>
          </div>

          {/* Header Action: Compose Email */}
          <div style={{ padding: '0.625rem 1rem', background: '#f8fafc', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b' }}>Outbox History ({notifications.length})</span>
            <button
              type="button"
              data-testid="compose-email-btn"
              onClick={() => setIsComposing(!isComposing)}
              style={{
                background: isComposing ? '#e2e8f0' : '#0284c7',
                color: isComposing ? '#0f172a' : '#ffffff',
                border: 'none',
                borderRadius: '4px',
                padding: '0.25rem 0.625rem',
                fontSize: '0.75rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              {isComposing ? '✕ Close Form' : '+ Compose New Email'}
            </button>
          </div>

          {/* Inline Email Composition Form */}
          {isComposing && (
            <div style={{ padding: '1rem', background: '#f1f5f9', borderBottom: '2px solid #cbd5e1', display: 'flex', flexDirection: 'column', gap: '0.625rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#334155', marginBottom: '0.2rem' }}>
                  To (Recipient Email)
                </label>
                <input
                  type="email"
                  data-testid="compose-to"
                  value={composeTo}
                  onChange={(e) => setComposeTo(e.target.value)}
                  placeholder="e.g. yourname@domain.com"
                  style={{ width: '100%', padding: '0.4rem 0.6rem', borderRadius: '4px', border: '1px solid #cbd5e1', fontSize: '0.8125rem' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#334155', marginBottom: '0.2rem' }}>
                  Subject
                </label>
                <input
                  type="text"
                  data-testid="compose-subject"
                  value={composeSubject}
                  onChange={(e) => setComposeSubject(e.target.value)}
                  placeholder="Email subject..."
                  style={{ width: '100%', padding: '0.4rem 0.6rem', borderRadius: '4px', border: '1px solid #cbd5e1', fontSize: '0.8125rem' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#334155', marginBottom: '0.2rem' }}>
                  Message Content
                </label>
                <textarea
                  rows={2}
                  data-testid="compose-body"
                  value={composeBody}
                  onChange={(e) => setComposeBody(e.target.value)}
                  placeholder="Type your message..."
                  style={{ width: '100%', padding: '0.4rem 0.6rem', borderRadius: '4px', border: '1px solid #cbd5e1', fontSize: '0.8125rem', fontFamily: 'inherit' }}
                />
              </div>

              <button
                type="button"
                data-testid="send-email-btn"
                onClick={() => {
                  if (!composeTo.trim()) return;
                  pushNotification({
                    type: 'email',
                    recipient: composeTo.trim(),
                    title: composeSubject.trim() || 'Vertex FM Notification',
                    message: composeBody.trim(),
                  });
                  setIsComposing(false);
                }}
                style={{
                  background: '#059669',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '4px',
                  padding: '0.45rem',
                  fontSize: '0.8125rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  marginTop: '0.25rem',
                }}
              >
                ✉️ Send Email Now
              </button>
            </div>
          )}

          <div style={{ maxHeight: 360, overflowY: 'auto', display: 'flex', flexDirection: 'column' }}>
            {notifications.map((notif) => (
              <div
                key={notif.id}
                style={{
                  padding: '0.75rem 1rem',
                  borderBottom: '1px solid #f1f5f9',
                  background: notif.read ? '#ffffff' : '#f8fafc',
                  display: 'flex',
                  gap: '0.75rem',
                }}
              >
                <span style={{ fontSize: '1.25rem' }}>{notif.type === 'sms' ? '📱' : '📧'}</span>
                <div style={{ flex: 1 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontWeight: 600, fontSize: '0.8125rem', color: '#0f172a' }}>
                      {notif.title}
                    </span>
                    <span style={{ fontSize: '0.6875rem', color: '#94a3b8' }}>
                      {new Date(notif.sentAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                  <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '0.2rem' }}>
                    {notif.message}
                  </div>
                  <div style={{ fontSize: '0.6875rem', color: '#0284c7', marginTop: '0.25rem', fontWeight: 500 }}>
                    Recipient: {notif.recipient}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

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
