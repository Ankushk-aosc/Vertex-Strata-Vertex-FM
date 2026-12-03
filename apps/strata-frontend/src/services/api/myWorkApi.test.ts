// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { approvalFor, decideApproval, fetchMyApprovals, fetchOpenWorks, invoiceNextStep, invoicesToDo, type Approval } from './myWorkApi';
import type { SupplierInvoice } from './strataFinanceMore';

beforeEach(() => {
  window.__VERTEX_CONFIG__ = { apiBaseUrl: 'http://api.test/api/v1' };
});
afterEach(() => vi.restoreAllMocks());
const ok = (body: unknown) => vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify(body), { status: 200 }));

describe('Strata my work', () => {
  it('asks only for pending approvals this user may decide', async () => {
    const f = ok({ data: [] });
    await fetchMyApprovals();
    expect(f.mock.calls[0][0]).toBe('http://api.test/api/v1/approvals?status=pending&mine=true');
  });

  it('records a decision', async () => {
    const f = ok({ id: 'a1' });
    await decideApproval('a1', 'reject', 'wrong amount');
    expect(f.mock.calls[0][0]).toBe('http://api.test/api/v1/approvals/a1/decision');
    expect(JSON.parse(String(f.mock.calls[0][1]?.body))).toEqual({ decision: 'reject', comment: 'wrong amount' });
  });

  it('keeps only works orders still open', async () => {
    ok({ data: ['draft', 'issued', 'accepted', 'completed', 'invoiced', 'closed', 'cancelled'].map((status, i) => ({ id: String(i), status })) });
    expect((await fetchOpenWorks()).map((w) => w.status)).toEqual(['draft', 'issued', 'accepted', 'completed']);
  });

  it('keeps invoices that need a person and matches an invoice to its approval', () => {
    const inv = (id: string, status: string) => ({ id, status }) as SupplierInvoice;
    expect(invoicesToDo([inv('1', 'received'), inv('2', 'coded'), inv('3', 'pending_approval'), inv('4', 'approved'), inv('5', 'paid')]).map((i) => i.id)).toEqual(['1', '2', '3']);
    expect(invoiceNextStep('received')).toMatch(/Code/);
    const a = (subjectType: string, subjectId: string) => ({ id: `${subjectType}-${subjectId}`, subjectType, subjectId }) as Approval;
    expect(approvalFor('3', [a('budget', '3'), a('supplier_invoice', '3')])?.id).toBe('supplier_invoice-3');
    expect(approvalFor('9', [a('supplier_invoice', '3')])).toBeUndefined();
  });
});
