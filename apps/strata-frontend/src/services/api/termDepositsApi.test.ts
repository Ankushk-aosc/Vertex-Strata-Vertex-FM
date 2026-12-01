// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bpsFromPercentText, matureTermDeposit, percentText, placeTermDeposit } from './termDepositsApi';

beforeEach(() => {
  window.__VERTEX_CONFIG__ = { apiBaseUrl: 'http://api.test/api/v1' };
});
afterEach(() => vi.restoreAllMocks());

describe('term deposits API (FE-08)', () => {
  it('parses an annual rate into basis points', () => {
    expect(bpsFromPercentText('4.85')).toBe(485);
    expect(bpsFromPercentText('5%')).toBe(500);
    expect(bpsFromPercentText('0.5')).toBe(50);
    expect(bpsFromPercentText('50')).toBe(5000);
    expect(bpsFromPercentText('50.01')).toBeNull();
    expect(bpsFromPercentText('4.855')).toBeNull();
    expect(bpsFromPercentText('abc')).toBeNull();
    expect(percentText(485)).toBe('4.85%');
  });

  it('places a deposit with the principal as money and an Idempotency-Key', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ id: 'td' }), { status: 201 }));
    await placeTermDeposit('s1', { fund: 'admin', bank: 'NAB', accountRef: 'X', principalCents: 10_000, rateBps: 485, placedOn: '2026-12-01', maturesOn: '2027-03-01' }, 'k1');
    const [url, init] = f.mock.calls[0];
    expect(url).toBe('http://api.test/api/v1/strata/schemes/s1/term-deposits');
    expect((init?.headers as Record<string, string>)['Idempotency-Key']).toBe('k1');
    expect(JSON.parse(String(init?.body))).toEqual({ fund: 'admin', bank: 'NAB', accountRef: 'X', principal: { amountCents: 10_000 }, rateBps: 485, placedOn: '2026-12-01', maturesOn: '2027-03-01' });
  });

  it('matures a deposit with the interest received', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ id: 'td' }), { status: 200 }));
    await matureTermDeposit('td1', { maturedOn: '2027-03-01', interestCents: 120 }, 'k2');
    expect(f.mock.calls[0][0]).toBe('http://api.test/api/v1/strata/term-deposits/td1/mature');
    expect(JSON.parse(String(f.mock.calls[0][1]?.body))).toEqual({ maturedOn: '2027-03-01', interest: { amountCents: 120 } });
  });
});
