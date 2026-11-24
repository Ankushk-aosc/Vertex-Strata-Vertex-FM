import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { describe, expect, it, vi, afterEach } from 'vitest';
import { WorkOrdersBoard } from './WorkOrdersBoard';
import { ServiceRequestForm } from './ServiceRequestForm';
import { SupplierList } from './SupplierList';
import { AuditTimeline } from './AuditTimeline';
import { FmConsole } from './FmConsole';
import { INITIAL_WORK_ORDERS, INITIAL_SUPPLIERS, INITIAL_AUDIT_EVENTS } from './types';

describe('FM Frontend UI Components', () => {
  afterEach(() => {
    cleanup();
  });
  describe('WorkOrdersBoard', () => {
    it('renders all status columns and work order cards', () => {
      render(<WorkOrdersBoard workOrders={INITIAL_WORK_ORDERS} />);

      // Columns exist
      expect(screen.getByTestId('column-draft')).toBeTruthy();
      expect(screen.getByTestId('column-dispatched')).toBeTruthy();
      expect(screen.getByTestId('column-in_progress')).toBeTruthy();
      expect(screen.getByTestId('column-completed')).toBeTruthy();

      // Card titles rendered
      expect(screen.getByText(/Main Lobby Lift Car 1 Entrapment/)).toBeTruthy();
      expect(screen.getByText(/Car Park B2 Drainage Sump Pump/)).toBeTruthy();
    });

    it('filters cards by priority', () => {
      render(<WorkOrdersBoard workOrders={INITIAL_WORK_ORDERS} />);
      const p1Button = screen.getByTestId('filter-P1');
      fireEvent.click(p1Button);

      expect(screen.getByText(/Main Lobby Lift Car 1 Entrapment/)).toBeTruthy();
      expect(screen.queryByText(/Car Park B2 Drainage Sump Pump/)).toBeNull();
    });

    it('triggers status transition when button is clicked', () => {
      const handleTransition = vi.fn();
      render(<WorkOrdersBoard workOrders={INITIAL_WORK_ORDERS} onTransition={handleTransition} />);

      const holdButton = screen.getByRole('button', { name: 'Hold' });
      fireEvent.click(holdButton);

      expect(handleTransition).toHaveBeenCalledWith('wo-101', 'on_hold');
    });

    it('opens quotation modal and submits contractor quote', () => {
      const handleUpdateQuote = vi.fn();
      render(<WorkOrdersBoard workOrders={INITIAL_WORK_ORDERS} onUpdateQuote={handleUpdateQuote} />);

      const enterQuoteBtn = screen.getByRole('button', { name: /Enter Quote/ });
      fireEvent.click(enterQuoteBtn);

      expect(screen.getByTestId('quotation-modal')).toBeTruthy();
      expect(screen.getByText('Quotation & Contractor Assignment')).toBeTruthy();

      const approveBtn = screen.getByRole('button', { name: /✓ Approve & Dispatch/ });
      fireEvent.click(approveBtn);

      expect(handleUpdateQuote).toHaveBeenCalledWith(
        'wo-103',
        expect.objectContaining({
          costCents: expect.any(Number),
          approveAndDispatch: true,
        })
      );
    });
  });

  describe('ServiceRequestForm', () => {
    it('submits a new service request and shows success state', () => {
      const handleSubmit = vi.fn();
      render(<ServiceRequestForm onSubmit={handleSubmit} />);

      const titleInput = screen.getByPlaceholderText(/Broken exhaust fan/);
      const descInput = screen.getByPlaceholderText(/Provide specific details/);

      fireEvent.change(titleInput, { target: { value: 'Broken glass in pool area' } });
      fireEvent.change(descInput, { target: { value: 'Shattered glass panel near sun lounge' } });

      const submitButton = screen.getByRole('button', { name: 'Submit Service Request' });
      fireEvent.click(submitButton);

      expect(handleSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Broken glass in pool area',
          description: 'Shattered glass panel near sun lounge',
          priority: 'P3',
        })
      );

      expect(screen.getByTestId('request-submitted-success')).toBeTruthy();
    });
  });

  describe('SupplierList', () => {
    it('renders supplier compliance badges and Child-Safe flags', () => {
      render(<SupplierList suppliers={INITIAL_SUPPLIERS} />);

      expect(screen.getByTestId('supplier-row-sup-apex-elevators')).toBeTruthy();
      expect(screen.getByTestId('supplier-row-sup-rapid-spark')).toBeTruthy();

      // Verified WWC badge for compliant supplier
      expect(screen.getAllByText('✓ Verified WWC').length).toBeGreaterThan(0);

      // Blocked badge for expired supplier
      expect(screen.getByText(/Non-Compliant \(Blocked\)/)).toBeTruthy();
    });

    it('filters suppliers by category', () => {
      render(<SupplierList suppliers={INITIAL_SUPPLIERS} />);

      const plumbingBtn = screen.getByRole('button', { name: 'Plumbing' });
      fireEvent.click(plumbingBtn);

      expect(screen.getByTestId('supplier-row-sup-swift-plumbing')).toBeTruthy();
      expect(screen.queryByTestId('supplier-row-sup-apex-elevators')).toBeNull();
    });
  });

  describe('AuditTimeline', () => {
    it('renders hash-chained events and security verification badge', () => {
      render(<AuditTimeline events={INITIAL_AUDIT_EVENTS} />);

      expect(screen.getByText('✓ Hash Chain Verified')).toBeTruthy();
      expect(screen.getByText('service_request.created')).toBeTruthy();
      expect(screen.getByText('work_order.dispatched')).toBeTruthy();
    });
  });

  describe('FmConsole Integrated Workspace', () => {
    it('renders header KPIs and switches between tabs', () => {
      render(<FmConsole />);

      // Top stats
      expect(screen.getByText('Vertex FM Operations Hub')).toBeTruthy();
      expect(screen.getByText('SLA Compliance Rate')).toBeTruthy();

      // Switch to Suppliers tab
      const suppliersTab = screen.getByRole('button', { name: '🛡️ Contractors & Compliance' });
      fireEvent.click(suppliersTab);
      expect(screen.getByTestId('supplier-row-sup-apex-elevators')).toBeTruthy();

      // Switch to Audit tab
      const auditTab = screen.getByRole('button', { name: '🔒 Tamper-Evident Audit' });
      fireEvent.click(auditTab);
      expect(screen.getByText('Cryptographically Chained Audit Trail')).toBeTruthy();
    });

    it('toggles notification center and views sent alerts', () => {
      render(<FmConsole />);

      const bellBtn = screen.getByTestId('notification-bell');
      expect(bellBtn).toBeTruthy();

      // Open drawer
      fireEvent.click(bellBtn);
      expect(screen.getByTestId('notification-drawer')).toBeTruthy();
      expect(screen.getByText('Notification Dispatch Center')).toBeTruthy();
      expect(screen.getByText(/Work Order Dispatched: WO-2026-00101/)).toBeTruthy();

      // Test composing a new email
      const composeBtn = screen.getByTestId('compose-email-btn');
      fireEvent.click(composeBtn);

      const toInput = screen.getByTestId('compose-to');
      fireEvent.change(toInput, { target: { value: 'test.user@example.com' } });

      const sendBtn = screen.getByTestId('send-email-btn');
      fireEvent.click(sendBtn);

      expect(screen.getAllByText('test.user@example.com', { exact: false }).length).toBeGreaterThan(0);
    });
  });
});
