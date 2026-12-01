import { apiGet, apiSend } from './vertexApi';

/** Strata term deposits (TD-01; API #113): GET/POST /strata/schemes/{id}/term-deposits, POST /strata/term-deposits/{id}/mature. */

export interface Money {
  amountCents: number;
  currency: string;
}

export interface TermDeposit {
  id: string;
  schemeId: string;
  fund: 'admin' | 'capital_works';
  bank: string;
  accountRef: string;
  principal: Money;
  rateBps: number;
  placedOn: string;
  maturesOn: string;
  daysToMaturity: number;
  expectedInterest: Money;
  status: 'active' | 'matured';
  interest: Money | null;
  maturedOn: string | null;
  notes: string | null;
}

export interface TermDepositList {
  data: TermDeposit[];
  totals: { activePrincipal: Money; expectedInterest: Money };
}

export const fetchTermDeposits = (schemeId: string) => apiGet<TermDepositList>(`/strata/schemes/${encodeURIComponent(schemeId)}/term-deposits`);

export interface PlaceInput {
  fund: 'admin' | 'capital_works';
  bank: string;
  accountRef: string;
  principalCents: number;
  rateBps: number;
  placedOn: string;
  maturesOn: string;
  notes?: string;
}

/** Posts DR 1010 / CR 1000. Keep `idempotencyKey` for the attempt and re-send it after a lost answer. */
export const placeTermDeposit = (schemeId: string, input: PlaceInput, idempotencyKey: string) => {
  const { principalCents, ...rest } = input;
  return apiSend<TermDeposit>('POST', `/strata/schemes/${encodeURIComponent(schemeId)}/term-deposits`, { ...rest, principal: { amountCents: principalCents } }, { idempotencyKey });
};

/** Posts DR 1000 / CR 1010 / CR 4100. */
export const matureTermDeposit = (id: string, input: { maturedOn: string; interestCents: number }, idempotencyKey: string) =>
  apiSend<TermDeposit>('POST', `/strata/term-deposits/${encodeURIComponent(id)}/mature`, { maturedOn: input.maturedOn, interest: { amountCents: input.interestCents } }, { idempotencyKey });

/** "4.85" -> 485 basis points; null when it is not a rate between 0 and 50 % with at most two decimals. */
export function bpsFromPercentText(text: string): number | null {
  const m = /^(\d{1,2})(?:\.(\d{1,2}))?$/.exec(text.trim().replace(/%$/, ''));
  if (!m) return null;
  const bps = Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
  return bps <= 5000 ? bps : null;
}

/** 485 -> "4.85%". */
export const percentText = (bps: number) => `${(bps / 100).toFixed(2)}%`;
