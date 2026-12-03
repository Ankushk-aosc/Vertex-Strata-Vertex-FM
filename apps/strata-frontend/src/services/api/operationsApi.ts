import { apiGet, apiSend } from './vertexApi';

/**
 * Operations screens (Works, Suppliers, Meetings): the real API only.
 * - Works: apps/api/src/strata/works (strata.workorder.manage throughout).
 * - Suppliers: apps/api/src/common/suppliers (supplier.manage).
 * - Meetings: apps/api/src/strata/meetings (strata.meeting.manage for staff routes). Voting rules are the D-05
 *   defaults, not signed off.
 * None of these writes takes an Idempotency-Key; the API guards repeats with state checks (409), so the screens lock
 * their buttons while a request is in flight and never retry on their own.
 */

const seg = (id: string) => encodeURIComponent(id);

export interface Money {
  amountCents: number;
  currency: string;
}

// ---- Works (quote requests, quotes, works orders) ---------------------------------------------------------------------

export interface QuoteRequest {
  id: string;
  schemeId: string;
  title: string;
  scope: string;
  estimate: Money | null;
  dueDate: string | null;
  /** open | awarded | cancelled */
  status: string;
  createdAt: string;
  quotesReceived?: number;
  suppliersInvited?: number;
}

export interface Quote {
  id: string;
  quoteRequestId: string;
  supplierId: string;
  supplierName: string | null;
  supplierComplianceStatus: string | null;
  amount: Money | null;
  gst: Money | null;
  total: Money | null;
  validUntil: string | null;
  documentId: string | null;
  /** invited | received | pending_approval | accepted | declined | withdrawn */
  status: string;
  receivedAt: string | null;
}

export interface QuoteRequestDetail extends QuoteRequest {
  quotes: Quote[];
  rules: { multipleQuotesAbove: Money; committeeThreshold: Money; quotesReceived: number; quotesRequired: number };
}

export interface WorkOrder {
  id: string;
  number: string;
  schemeId: string;
  supplierId: string;
  supplierName: string | null;
  quoteId: string | null;
  scope: string;
  approvedAmount: Money | null;
  status: WorkOrderStatus;
  createdAt: string;
}

export type WorkOrderStatus = 'draft' | 'issued' | 'accepted' | 'completed' | 'invoiced' | 'closed' | 'cancelled';

/** Staff moves the API allows (apps/api/src/strata/works/works.rules.ts STAFF_TRANSITIONS). */
export const WORK_ORDER_NEXT: Record<WorkOrderStatus, WorkOrderStatus[]> = {
  draft: ['issued', 'cancelled'],
  issued: ['accepted', 'cancelled'],
  accepted: ['completed', 'cancelled'],
  completed: ['invoiced', 'closed'],
  invoiced: ['closed'],
  closed: [],
  cancelled: [],
};

export async function fetchQuoteRequests(schemeId: string): Promise<QuoteRequest[]> {
  return (await apiGet<{ data?: QuoteRequest[] }>(`/strata/schemes/${seg(schemeId)}/quote-requests`)).data ?? [];
}

export function fetchQuoteRequest(id: string): Promise<QuoteRequestDetail> {
  return apiGet<QuoteRequestDetail>(`/strata/quote-requests/${seg(id)}`);
}

export function createQuoteRequest(
  schemeId: string,
  body: { title: string; scope: string; estimateCents?: number; dueDate?: string; supplierIds: string[] },
): Promise<QuoteRequestDetail> {
  return apiSend<QuoteRequestDetail>('POST', `/strata/schemes/${seg(schemeId)}/quote-requests`, body);
}

export function cancelQuoteRequest(id: string): Promise<unknown> {
  return apiSend('POST', `/strata/quote-requests/${seg(id)}/cancel`);
}

export function recordQuote(requestId: string, body: { supplierId: string; amountCents: number; gstCents?: number; validUntil?: string }): Promise<unknown> {
  return apiSend('POST', `/strata/quote-requests/${seg(requestId)}/quotes`, body);
}

/** Accepts a received quote: awarded at once (a draft works order), or sent for committee approval above the threshold. */
export function acceptQuote(quoteId: string): Promise<{ status: 'awarded' | 'pending_approval'; approvalId: string | null; workOrder: WorkOrder | null }> {
  return apiSend('POST', `/strata/quotes/${seg(quoteId)}/accept`);
}

export async function fetchWorkOrders(schemeId: string): Promise<WorkOrder[]> {
  return (await apiGet<{ data?: WorkOrder[] }>('/strata/work-orders', { schemeId })).data ?? [];
}

export function moveWorkOrder(id: string, to: WorkOrderStatus, note?: string): Promise<WorkOrder> {
  return apiSend<WorkOrder>('POST', `/strata/work-orders/${seg(id)}/transitions`, note ? { to, note } : { to });
}

// ---- Suppliers ----------------------------------------------------------------------------------------------------------

export interface Supplier {
  id: string;
  name: string;
  taxId: string | null;
  trades: string[] | null;
  email: string | null;
  phone: string | null;
  status: string;
  /** e.g. compliant | expiring | non_compliant | pending */
  complianceStatus: string | null;
}

/** All suppliers (follows the cursor, at most `max`). */
export async function fetchSuppliers(max = 1000): Promise<Supplier[]> {
  const out: Supplier[] = [];
  let cursor: string | undefined;
  do {
    const page = await apiGet<{ data?: Supplier[]; nextCursor?: string | null }>('/suppliers', { limit: '100', sort: 'name', ...(cursor ? { cursor } : {}) });
    out.push(...(page.data ?? []));
    cursor = page.nextCursor ?? undefined;
  } while (cursor && out.length < max);
  return out;
}

export function createSupplier(body: { name: string; taxId?: string; trades?: string[]; email?: string; phone?: string }): Promise<Supplier> {
  return apiSend<Supplier>('POST', '/suppliers', body);
}

export function setSupplierStatus(id: string, status: 'active' | 'inactive'): Promise<Supplier> {
  return apiSend<Supplier>('PATCH', `/suppliers/${seg(id)}`, { status });
}

/** "Plumbing, fire safety" -> ['plumbing', 'fire_safety'] (the API accepts lower-case words joined by underscores). */
export function tradesFromText(text: string): string[] {
  return [
    ...new Set(
      text
        .split(',')
        .map((t) => t.trim().toLowerCase().replace(/[\s-]+/g, '_').replace(/[^a-z_]/g, ''))
        .filter((t) => t.length >= 2 && t.length <= 30),
    ),
  ];
}

export const tradeText = (t: string) => t.replace(/_/g, ' ');

// ---- Meetings -----------------------------------------------------------------------------------------------------------

export type MeetingType = 'agm' | 'egm' | 'committee';
export type MeetingMode = 'online' | 'onsite' | 'hybrid';
export type MeetingStatus = 'draft' | 'notice_issued' | 'open' | 'closed' | 'minutes_published' | 'cancelled';

export interface Meeting {
  id: string;
  schemeId: string;
  type: MeetingType;
  scheduledAt: string;
  mode: MeetingMode;
  location: string | null;
  /** The online meeting link (strata.meetings.video_link); set when the meeting is created. */
  videoLink: string | null;
  recordDate: string | null;
  quorumPct: number;
  status: MeetingStatus;
  noticeSentAt: string | null;
  openedAt: string | null;
  closedAt: string | null;
  createdAt: string;
}

export interface Motion {
  id: string;
  meetingId: string;
  number: number;
  title: string;
  body: string | null;
  resolutionType: 'ordinary' | 'special' | 'unanimous' | 'committee';
  weighting: 'per_lot' | 'entitlement';
  secretBallot: boolean;
  /** draft | open | carried | lost */
  status: string;
  votesRecorded: number;
  result: { outcome?: string; for?: number; against?: number; abstain?: number; votesCast?: number; lotsVoted?: number } | null;
}

export interface MeetingDetail extends Meeting {
  motions: Motion[];
  proxies: Array<{ id: string; grantorLotId: string; lotNumber: string; proxyContactId: string; proxyName: string | null; documentId: string | null }>;
  attendance: Array<{ lotId: string; lotNumber: string; recordedAt: string }>;
  quorum: { representedLots: number; totalLots: number; quorumPct: number; met: boolean };
}

export interface NewMeeting {
  type: MeetingType;
  scheduledAt: string;
  mode: MeetingMode;
  location?: string;
  videoLink?: string;
  recordDate?: string;
  quorumPct?: number;
}

/** Moves the API allows (apps/api/src/strata/meetings/meetings.rules.ts MEETING_TRANSITIONS). */
export const MEETING_NEXT: Record<MeetingStatus, MeetingStatus[]> = {
  draft: ['notice_issued', 'cancelled'],
  notice_issued: ['open', 'cancelled'],
  open: ['closed'],
  closed: ['minutes_published'],
  minutes_published: [],
  cancelled: [],
};

/** Notice period default in days (D-05 default, not signed off); a scheme may override it. */
export const DEFAULT_NOTICE_DAYS: Record<MeetingType, number> = { agm: 21, egm: 21, committee: 7 };

export async function fetchMeetings(schemeId: string): Promise<Meeting[]> {
  return (await apiGet<{ data?: Meeting[] }>(`/strata/schemes/${seg(schemeId)}/meetings`)).data ?? [];
}

export function fetchMeeting(id: string): Promise<MeetingDetail> {
  return apiGet<MeetingDetail>(`/strata/meetings/${seg(id)}`);
}

export function createMeeting(schemeId: string, body: NewMeeting): Promise<MeetingDetail> {
  return apiSend<MeetingDetail>('POST', `/strata/schemes/${seg(schemeId)}/meetings`, body);
}

export function addMotion(meetingId: string, body: { title: string; body?: string; resolutionType: Motion['resolutionType']; weighting?: Motion['weighting']; secretBallot?: boolean }): Promise<Motion> {
  return apiSend<Motion>('POST', `/strata/meetings/${seg(meetingId)}/motions`, body);
}

export function lodgeProxy(meetingId: string, body: { grantorLotId: string; proxyContactId: string }): Promise<MeetingDetail> {
  return apiSend<MeetingDetail>('POST', `/strata/meetings/${seg(meetingId)}/proxies`, body);
}

export function recordAttendance(meetingId: string, lotIds: string[]): Promise<MeetingDetail> {
  return apiSend<MeetingDetail>('POST', `/strata/meetings/${seg(meetingId)}/attendance`, { lotIds });
}

export function moveMeeting(meetingId: string, to: Exclude<MeetingStatus, 'draft'>): Promise<MeetingDetail> {
  return apiSend<MeetingDetail>('POST', `/strata/meetings/${seg(meetingId)}/transitions`, { to });
}

/** Staff record a lot's vote (e.g. onsite); the voter is the lot's proxy or its primary owner. */
export function recordVote(motionId: string, lotId: string, choice: 'for' | 'against' | 'abstain'): Promise<unknown> {
  return apiSend('POST', `/strata/motions/${seg(motionId)}/recorded-votes`, { lotId, choice });
}

/**
 * A `datetime-local` value ("2027-02-01T18:30", the browser's local time) to an ISO instant the API accepts.
 * null when it is not a valid date and time.
 */
export function isoFromLocal(local: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local)) return null;
  const d = new Date(local);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** Only http(s) links are shown as clickable, so a stored value can never run script. */
export function safeLink(url: string | null): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null;
  } catch {
    return null;
  }
}

/** Whole days from now until the meeting (negative when it is past). */
export function daysUntil(iso: string, now = new Date()): number {
  return Math.floor((new Date(iso).getTime() - now.getTime()) / 86_400_000);
}

export const MEETING_TYPE_TEXT: Record<MeetingType, string> = { agm: 'AGM', egm: 'EGM', committee: 'Committee meeting' };
export const MEETING_STATUS_TEXT: Record<MeetingStatus, string> = {
  draft: 'Draft',
  notice_issued: 'Notice issued',
  open: 'Open',
  closed: 'Closed',
  minutes_published: 'Minutes published',
  cancelled: 'Cancelled',
};
export const MEETING_MOVE_TEXT: Record<Exclude<MeetingStatus, 'draft'>, string> = {
  notice_issued: 'Issue notice',
  open: 'Open meeting',
  closed: 'Close and tally',
  minutes_published: 'Mark minutes published',
  cancelled: 'Cancel meeting',
};
export const WORK_ORDER_MOVE_TEXT: Record<Exclude<WorkOrderStatus, 'draft'>, string> = {
  issued: 'Issue',
  accepted: 'Mark accepted',
  completed: 'Mark completed',
  invoiced: 'Mark invoiced',
  closed: 'Close',
  cancelled: 'Cancel',
};
