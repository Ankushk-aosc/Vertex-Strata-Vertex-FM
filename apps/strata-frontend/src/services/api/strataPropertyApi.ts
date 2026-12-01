import { getAccessToken } from '../auth/oidc';
import { ApiProblemError, apiGet, apiSend, getApiBaseUrl, type ProblemBody } from './vertexApi';

/**
 * Strata property screens (FE-07): scheme register, strata roll and lots, owners, insurance and compliance, lot
 * ledger. Every call is the real API (apps/api/src/strata/register, insurance, ledger, reports; /contacts).
 */

export interface Money {
  amountCents: number;
  currency: string;
}

export interface Address {
  line1?: string;
  line2?: string;
  suburb?: string;
  state?: string;
  postcode?: string;
  country?: string;
}

export interface Scheme {
  id: string;
  name: string;
  registrationNo: string;
  jurisdiction: string;
  address: Address | null;
  fyStartMonth: number;
  levyFrequency: string;
  firstDueDate: string;
  gstRegistered: boolean;
  status: string;
  lotCount: number;
  totalEntitlement: number;
}

export interface Lot {
  id: string;
  schemeId: string;
  buildingId: string | null;
  lotNumber: string;
  unitLabel: string | null;
  floorLabel: string | null;
  entitlement: number;
  lotType: string;
  crn: string;
  owners: Array<{ contactId: string; name: string; sharePct: number }>;
}

export interface Roll {
  schemeId: string;
  schemeName: string;
  asAt: string;
  lots: Array<{ lotId: string; lotNumber: string; unitLabel: string | null; entitlement: number; owners: Array<{ contactId: string; name: string; sharePct: number }>; occupiers: Array<{ contactId: string; name: string }> }>;
}

export interface Policy {
  id: string;
  schemeId: string;
  insurer: string;
  policyNo: string;
  type: string;
  sumInsuredCents: number | null;
  premiumCents: number | null;
  startDate: string;
  endDate: string;
  status: 'pending' | 'active' | 'expiring' | 'expired' | 'renewed';
  daysToExpiry: number;
  notes: string | null;
}

export interface ComplianceItem {
  id: string;
  schemeId: string;
  type: string;
  dueDate: string;
  status: 'open' | 'due_soon' | 'overdue' | 'completed';
  daysToDue: number;
  notes: string | null;
  completedAt: string | null;
}

export interface LedgerLine {
  date: string;
  type: string;
  fund: string | null;
  description: string;
  debit: Money;
  credit: Money;
  runningBalance: Money;
}

export interface LotLedger {
  lotId: string;
  openingBalance: Money;
  closingBalance: Money;
  lines: LedgerLine[];
}

interface Page<T> {
  data: T[];
  nextCursor: string | null;
}

const seg = (id: string) => encodeURIComponent(id);

/** Follows the cursor to the end (at most `max` rows). */
async function allPages<T>(path: string, params: Record<string, string> = {}, max = 2000): Promise<T[]> {
  const out: T[] = [];
  let cursor: string | undefined;
  do {
    const page = await apiGet<Page<T>>(path, { ...params, limit: '100', ...(cursor ? { cursor } : {}) });
    out.push(...page.data);
    cursor = page.nextCursor ?? undefined;
  } while (cursor && out.length < max);
  return out;
}

// ---- schemes

export const fetchAllSchemes = () => allPages<Scheme>('/strata/schemes');
export const fetchScheme = (id: string) => apiGet<Scheme>(`/strata/schemes/${seg(id)}`);
export interface NewScheme {
  name: string;
  registrationNo: string;
  jurisdiction: string;
  address: Address;
  levyFrequency: 'monthly' | 'quarterly' | 'half_yearly' | 'annual';
  firstDueDate: string;
  gstRegistered?: boolean;
}
export const createScheme = (body: NewScheme) => apiSend<Scheme>('POST', '/strata/schemes', body);

// ---- roll and lots

export const fetchRoll = (schemeId: string) => apiGet<Roll>(`/strata/schemes/${seg(schemeId)}/roll`);
export const fetchLots = (schemeId: string) => allPages<Lot>(`/strata/schemes/${seg(schemeId)}/lots`);
export const fetchLot = (id: string) => apiGet<Lot>(`/strata/lots/${seg(id)}`);
export interface NewLot {
  lotNumber: string;
  unitLabel?: string;
  floorLabel?: string;
  entitlement: number;
  lotType?: 'residential' | 'commercial' | 'parking' | 'storage';
}
export const createLot = (schemeId: string, body: NewLot) => apiSend<Lot>('POST', `/strata/schemes/${seg(schemeId)}/lots`, body);

/** Adds an owner: creates the person's contact, then records the ownership from `validFrom`. */
export async function addOwner(lotId: string, input: { firstName: string; lastName: string; email?: string; phone?: string; validFrom: string; ownershipType: 'owner_occupier' | 'investor' | 'company'; endCurrentOwnership: boolean }) {
  const contact = await apiSend<{ id: string }>('POST', '/contacts', {
    kind: 'person',
    firstName: input.firstName,
    lastName: input.lastName,
    ...(input.email ? { email: input.email } : {}),
    ...(input.phone ? { phone: input.phone } : {}),
    roles: ['owner'],
  });
  return apiSend<{ id: string }>('POST', `/strata/lots/${seg(lotId)}/ownerships`, { contactId: contact.id, validFrom: input.validFrom, ownershipType: input.ownershipType, endCurrentOwnership: input.endCurrentOwnership });
}

// ---- insurance and compliance

export const fetchPolicies = async (schemeId: string) => (await apiGet<{ data: Policy[] }>(`/strata/schemes/${seg(schemeId)}/insurance-policies`)).data;
export const createPolicy = (schemeId: string, body: { insurer: string; policyNo: string; type: string; sumInsuredCents?: number | null; premiumCents?: number | null; startDate: string; endDate: string; notes?: string }) =>
  apiSend<Policy>('POST', `/strata/schemes/${seg(schemeId)}/insurance-policies`, body);
export const renewPolicy = (id: string, body: { policyNo: string; endDate: string; startDate?: string; premiumCents?: number | null; sumInsuredCents?: number | null }) =>
  apiSend<{ previous: Policy; policy: Policy }>('POST', `/strata/insurance-policies/${seg(id)}/renew`, body);
export const fetchComplianceItems = async (schemeId: string) => (await apiGet<{ data: ComplianceItem[] }>(`/strata/schemes/${seg(schemeId)}/compliance-items`)).data;
export const createComplianceItem = (schemeId: string, body: { type: string; dueDate: string; notes?: string }) => apiSend<ComplianceItem>('POST', `/strata/schemes/${seg(schemeId)}/compliance-items`, body);
export const completeComplianceItem = (id: string, body: { nextDueDate?: string; notes?: string }) => apiSend<{ item: ComplianceItem; next: ComplianceItem | null }>('POST', `/strata/compliance-items/${seg(id)}/complete`, body);

// ---- lot ledger and owner statement

export const fetchLotLedger = (lotId: string) => apiGet<LotLedger>(`/strata/lots/${seg(lotId)}/ledger`);

/** GET /strata/reports/owner-statement?format=pdf as a file (signed-in fetch; the browser saves it). */
export async function downloadOwnerStatement(lotId: string, fileName: string): Promise<void> {
  const url = new URL(`${getApiBaseUrl().replace(/\/+$/, '')}/strata/reports/owner-statement`);
  url.searchParams.set('lotId', lotId);
  url.searchParams.set('format', 'pdf');
  const token = await getAccessToken();
  const res = await fetch(url.toString(), { headers: token ? { Authorization: `Bearer ${token}`, Accept: 'application/pdf' } : { Accept: 'application/pdf' } });
  if (!res.ok) {
    const problem: ProblemBody = await res.json().catch(() => ({ detail: res.statusText }));
    throw new ApiProblemError(res.status, problem);
  }
  const blob = await res.blob();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

/** "Lot 3 (A3)". */
export const lotLabel = (l: { lotNumber: string; unitLabel: string | null }) => `Lot ${l.lotNumber}${l.unitLabel ? ` (${l.unitLabel})` : ''}`;

/** Share of the scheme's total entitlement, one decimal. */
export const entitlementPct = (entitlement: number, total: number) => (total > 0 ? Math.round((entitlement / total) * 1000) / 10 : 0);
