/**
 * VX-061 acceptance: DataTable pages 120 rows by cursor with no duplicates; server 422 errors land on the right
 * fields; axe reports 0 serious/critical issues on every component (rendered here instead of Storybook — flagged).
 */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import {
  ApprovalCard,
  ConfirmDialog,
  DataTable,
  DocumentUploader,
  EmptyState,
  EntityHeader,
  ErrorState,
  KPIRow,
  KPITile,
  LedgerTable,
  MoneyInput,
  MoneyText,
  type PageRequest,
  PhotoCapture,
  SLAClock,
  ServerForm,
  Skeleton,
  StatusBadge,
  TextField,
  formatMoney,
  parseMoney,
  pointerToField,
  problemToFieldErrors,
  slaClockState,
} from './index';

afterEach(cleanup);

interface Row {
  id: string;
  name: string;
  amountCents: number;
}
const ROWS: Row[] = Array.from({ length: 120 }, (_, i) => ({ id: `r${String(i + 1).padStart(3, '0')}`, name: `Lot ${i + 1}`, amountCents: (i + 1) * 1001 }));

/** A fake keyset API: the cursor is the last id served. */
function fakeApi() {
  const calls: PageRequest[] = [];
  const fetchPage = vi.fn(async (req: PageRequest) => {
    calls.push(req);
    const sorted = [...ROWS].sort((a, b) => (req.sort === '-name' ? b.id.localeCompare(a.id) : a.id.localeCompare(b.id)));
    const start = req.cursor ? sorted.findIndex((r) => r.id === req.cursor) + 1 : 0;
    const data = sorted.slice(start, start + req.limit);
    return { data, nextCursor: start + req.limit < sorted.length ? data.at(-1)!.id : null };
  });
  return { calls, fetchPage };
}

const shownKeys = (container: HTMLElement) => [...container.querySelectorAll('tbody tr[data-row-key]')].map((r) => r.getAttribute('data-row-key')!);

describe('DataTable', () => {
  it('pages through 120 rows via cursor with no duplicates, and back', async () => {
    const api = fakeApi();
    const { container } = render(
      <DataTable caption="Lots" columns={[{ key: 'name', header: 'Name', sortable: true }, { key: 'amountCents', header: 'Balance', align: 'right', cell: (r: Row) => <MoneyText cents={r.amountCents} currency="AUD" /> }]} fetchPage={api.fetchPage} rowKey={(r) => r.id} />,
    );
    const seen: string[] = [];
    for (let page = 1; page <= 5; page++) {
      await waitFor(() => expect(shownKeys(container)[0]).toBe(ROWS[(page - 1) * 25]!.id));
      seen.push(...shownKeys(container));
      const next = screen.getByRole('button', { name: 'Next' }) as HTMLButtonElement;
      if (page < 5) fireEvent.click(next);
      else await waitFor(() => expect(next.disabled).toBe(true));
    }
    expect(seen).toHaveLength(120);
    expect(new Set(seen).size).toBe(120);
    expect([...new Set(api.calls.map((c) => c.cursor))]).toEqual([undefined, 'r025', 'r050', 'r075', 'r100']);
    fireEvent.click(screen.getByRole('button', { name: 'Previous' }));
    await waitFor(() => expect(shownKeys(container)[0]).toBe('r076'));
  });

  it('sorts only whitelisted columns and restarts from the first page; filter chips can be removed', async () => {
    const api = fakeApi();
    const onFiltersChange = vi.fn();
    render(
      <DataTable caption="Lots" columns={[{ key: 'name', header: 'Name', sortable: true }, { key: 'amountCents', header: 'Balance' }]} fetchPage={api.fetchPage} rowKey={(r) => r.id} filters={[{ key: 'status', label: 'Status', value: 'open' }]} onFiltersChange={onFiltersChange} />,
    );
    await waitFor(() => expect(api.calls.length).toBeGreaterThan(0));
    expect(screen.queryByRole('button', { name: /Balance/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Name/ }));
    await waitFor(() => expect(api.calls.at(-1)).toMatchObject({ sort: 'name', cursor: undefined, filters: { status: 'open' } }));
    fireEvent.click(screen.getByRole('button', { name: /Name/ }));
    await waitFor(() => expect(api.calls.at(-1)?.sort).toBe('-name'));
    expect(screen.getByRole('columnheader', { name: /Name/ }).getAttribute('aria-sort')).toBe('descending');
    fireEvent.click(screen.getByRole('button', { name: 'Remove filter Status' }));
    expect(onFiltersChange).toHaveBeenCalledWith([]);
  });

  it('shows an error state with retry for a 5xx', async () => {
    const fetchPage = vi.fn().mockRejectedValueOnce({ title: 'Dependency unavailable', status: 503, traceId: 'abc123def456' }).mockResolvedValue({ data: [], nextCursor: null });
    render(<DataTable caption="Lots" columns={[{ key: 'name', header: 'Name' }]} fetchPage={fetchPage} rowKey={(r: Row) => r.id} />);
    expect(await screen.findByRole('alert')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Nothing to show yet')).toBeTruthy();
  });
});

describe('ServerForm — 422 mapping (FORMS.md, ERROR_MODEL.md)', () => {
  const schema = z.object({ name: z.string().min(1, 'Name is required'), registrationNo: z.string().min(1), address: z.object({ postcode: z.string() }) });

  it('maps errors[].path JSON Pointers onto the matching fields; unknown paths show at form level', async () => {
    const onSubmit = vi.fn(async () => ({
      status: 422,
      title: 'Validation failed',
      errors: [
        { path: '/registrationNo', code: 'DUPLICATE_REGISTRATION_NO', message: 'already used in this jurisdiction' },
        { path: '/address/postcode', code: 'INVALID', message: 'must be 4 digits' },
        { path: '/fyStartMonth', code: 'INVALID', message: 'must be 1–12' },
      ],
    }));
    render(
      <ServerForm schema={schema} defaultValues={{ name: 'Harbour View', registrationNo: 'CTS 50123', address: { postcode: '41' } }} fields={['name', 'registrationNo', 'address.postcode']} onSubmit={onSubmit}>
        {(form) => (
          <>
            <TextField form={form} name="name" label="Name" required />
            <TextField form={form} name="registrationNo" label="Registration number" required />
            <TextField form={form} name="address.postcode" label="Postcode" />
          </>
        )}
      </ServerForm>,
    );
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    });
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    const reg = screen.getByLabelText(/Registration number/);
    await waitFor(() => expect(reg.getAttribute('aria-invalid')).toBe('true'));
    expect(document.getElementById(reg.getAttribute('aria-describedby')!)?.textContent).toBe('already used in this jurisdiction');
    expect(screen.getByLabelText('Postcode').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByLabelText(/^Name/).getAttribute('aria-invalid')).toBeNull();
    expect(screen.getByRole('alert').textContent).toContain('fyStartMonth: must be 1–12');
  });

  it('validates on the client before calling the server', async () => {
    const onSubmit = vi.fn();
    render(
      <ServerForm schema={schema} defaultValues={{ name: '', registrationNo: 'x', address: { postcode: '4000' } }} fields={['name']} onSubmit={onSubmit}>
        {(form) => <TextField form={form} name="name" label="Name" />}
      </ServerForm>,
    );
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    });
    expect(await screen.findByText('Name is required')).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('pointer helpers', () => {
    expect(pointerToField('/address/postcode')).toBe('address.postcode');
    expect(pointerToField('/body/a~1b')).toBe('a/b');
    expect(problemToFieldErrors({ detail: 'Conflict' }, [])).toEqual({ fields: {}, form: ['Conflict'] });
  });
});

describe('money and SLA helpers', () => {
  it('formats and parses cents exactly; ledger negatives in parentheses', () => {
    expect(formatMoney(123456, 'AUD')).toBe('$1,234.56');
    expect(formatMoney(-9151, 'AUD', { parentheses: true })).toBe('($91.51)');
    expect(parseMoney('1,234.5')).toBe(123450);
    expect(parseMoney('0.1')).toBe(10);
    expect(parseMoney('1.234')).toBeNull();
    expect(parseMoney('(91.51)')).toBe(-9151);
  });

  it('MoneyInput reports integer cents', () => {
    const onChange = vi.fn();
    render(<MoneyInput aria-label="Amount" currency="AUD" valueCents={null} onChangeCents={onChange} />);
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '19.99' } });
    expect(onChange).toHaveBeenLastCalledWith(1999);
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '-5' } });
    expect(onChange).toHaveBeenLastCalledWith(null);
  });

  it('SLA clock: amber at 80 %, red at 100 % (BR-FM-03)', () => {
    const s = new Date('2026-11-25T08:00:00Z');
    const d = new Date('2026-11-25T12:00:00Z');
    expect(slaClockState(s, d, new Date('2026-11-25T11:00:00Z')).state).toBe('on_track');
    expect(slaClockState(s, d, new Date('2026-11-25T11:12:00Z')).state).toBe('at_risk');
    expect(slaClockState(s, d, new Date('2026-11-25T12:00:00Z')).state).toBe('breached');
  });

  it('ConfirmDialog needs the typed word', () => {
    const onConfirm = vi.fn();
    render(<ConfirmDialog open title="Lock reconciliation" description="This cannot be undone." confirmWord="LOCK" onConfirm={onConfirm} onCancel={() => undefined} destructive />);
    const dialog = screen.getByRole('alertdialog');
    const confirm = within(dialog).getByRole('button', { name: 'Confirm' }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    fireEvent.change(within(dialog).getByLabelText(/Type/), { target: { value: 'LOCK' } });
    fireEvent.click(confirm);
    expect(onConfirm).toHaveBeenCalledOnce();
  });
});

describe('accessibility (axe)', () => {
  it('reports 0 serious or critical issues on every component', async () => {
    const api = fakeApi();
    const { container } = render(
      <main>
        <EntityHeader title="Harbour View" status="active" facts={[{ label: 'Lots', value: 12 }, { label: 'Balance', value: <MoneyText cents={-1250} currency="AUD" ledger /> }]} actions={<button type="button">Edit</button>} />
        <StatusBadge status="non_compliant" />
        <SLAClock startedAt={new Date(Date.now() - 3_600_000)} dueAt={new Date(Date.now() + 3_600_000)} />
        <DataTable caption="Lots" columns={[{ key: 'name', header: 'Name', sortable: true }]} fetchPage={api.fetchPage} rowKey={(r: Row) => r.id} filters={[{ key: 'status', label: 'Status', value: 'open' }]} rowActions={() => [{ label: 'Open', onSelect: () => undefined }]} />
        <LedgerTable currency="AUD"
          lines={[
            { date: '2026-08-01', type: 'levy', fund: 'admin', description: 'Levy', debitCents: 75_000, creditCents: 0, runningBalanceCents: 75_000 },
            { date: '2026-09-01', type: 'penalty', description: 'Penalty', debitCents: 849, creditCents: 0, runningBalanceCents: 75_849 },
          ]}
        />
        <ApprovalCard title="Roof repair invoice" currency="AUD" amountCents={780_000} budgetCents={1_000_000} spentCents={300_000} onDecide={() => undefined} />
        <DocumentUploader api={{ init: async () => ({ documentId: 'd', uploadUrl: 'u' }), put: async () => undefined, complete: async () => undefined }} />
        <PhotoCapture onCapture={() => undefined} />
        <MoneyInput aria-label="Amount" currency="AUD" valueCents={1000} onChangeCents={() => undefined} />
        <Skeleton />
        <KPIRow label="Key figures">
          <KPITile label="Arrears" value="$12,400.00" note="Over 30 days" tone="warning" icon={<span>!</span>} />
        </KPIRow>
        <EmptyState title="No schemes yet" action={<button type="button">Create scheme</button>} />
        <ErrorState problem={{ title: 'Bank import failed', status: 503, traceId: '0123456789abcdef' }} onRetry={() => undefined} />
        <ConfirmDialog open title="Lock reconciliation" description="This cannot be undone." confirmWord="LOCK" onConfirm={() => undefined} onCancel={() => undefined} />
      </main>,
    );
    await waitFor(() => expect(container.querySelectorAll('tbody tr[data-row-key]').length).toBe(25));
    // jsdom has no layout or computed colours, so colour contrast is checked in the browser, not here.
    const results = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
  });
});

describe('KPITile (UI_CONSOLIDATION)', () => {
  it('shows the label, the value it is given and the note that explains the tone', () => {
    render(<KPITile label="Open work orders" value={42} note="3 at risk" tone="warning" />);
    expect(screen.getByText('Open work orders')).toBeTruthy();
    expect(screen.getByText('42')).toBeTruthy();
    expect(screen.getByText('3 at risk')).toBeTruthy();
    expect(screen.getByText('42').closest('[data-tone]')?.getAttribute('data-tone')).toBe('warning');
  });
});
