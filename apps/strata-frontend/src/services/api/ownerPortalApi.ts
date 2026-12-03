import { apiGet, apiSend } from './vertexApi';

/**
 * Vertex Owner Portal (API M6 apps/api/src/strata/portal; M3 voter routes in apps/api/src/strata/meetings; documents and
 * approvals from the platform). Everything is the signed-in user's own: the API reads the caller's contacts, never ids
 * from the request.
 */

const seg = (id: string) => encodeURIComponent(id);

export interface Money {
  amountCents: number;
  currency: string;
}

// ---- home, committee summary, payment ----------------------------------------------------------------------------------

export interface PortalLot {
  lotId: string;
  lotNumber: string;
  unitLabel: string | null;
  schemeId: string;
  schemeName: string;
  relation: 'owner' | 'occupier';
  crn: string | null;
  outstanding: Money | null;
  overdue: Money | null;
  nextDueDate: string | null;
  openCharges: number;
  canPay: boolean;
}

export interface PortalHome {
  asAt: string;
  currency: string;
  lots: PortalLot[];
  committee: Array<{ schemeId: string; schemeName: string; position: string | null; summary: boolean }>;
}

export interface SchemeSummary {
  schemeId: string;
  schemeName: string;
  asAt: string;
  trustCash: Money;
  adminCash: Money;
  capitalWorksCash: Money;
  unassignedCash: Money;
  bankBalance: Money | null;
  bankStatementDate: string | null;
  investments: Money;
  schemeArrears: Money;
}

export interface PaymentIntent {
  checkoutSessionId: string;
  checkoutUrl: string;
  amount: Money;
  chargeIds: string[];
}

/** strata.scheme.read. */
export const fetchPortalHome = () => apiGet<PortalHome>('/portal/home');
/** strata.ledger.read over the whole scheme (committee members, staff); owners get 404. */
export const fetchSchemeSummary = (schemeId: string) => apiGet<SchemeSummary>(`/portal/schemes/${seg(schemeId)}/summary`);
/** strata.payment.create, owner of the lot today. Keep `idempotencyKey` per attempt; re-send it after a lost answer. */
export const startPortalPayment = (lotId: string, idempotencyKey: string) => apiSend<PaymentIntent>('POST', '/portal/payments/intent', { lotId }, { idempotencyKey });

// ---- meetings and voting -----------------------------------------------------------------------------------------------

export interface VoterMeeting {
  id: string;
  schemeId: string;
  type: 'agm' | 'egm' | 'committee';
  scheduledAt: string | null;
  mode: 'online' | 'onsite' | 'hybrid';
  location: string | null;
  videoLink: string | null;
  recordDate: string | null;
  quorumPct: number;
  status: string;
}

export type VoteChoice = 'for' | 'against' | 'abstain';

export interface Ballot {
  meeting: VoterMeeting;
  lots: Array<{ lotId: string; lotNumber: string; viaProxy: boolean }>;
  motions: Array<{
    id: string;
    number: number;
    title: string;
    body: string | null;
    resolutionType: 'ordinary' | 'special' | 'unanimous' | 'committee';
    secretBallot: boolean;
    status: string;
    result: Record<string, unknown> | null;
    myVotes: Array<{ lotId: string; choice: VoteChoice | null }>;
  }>;
}

/** strata.vote.cast: meetings (notice issued or open) where the caller holds a vote. */
export const fetchMyMeetings = async () => (await apiGet<{ data: VoterMeeting[] }>('/strata/my-meetings')).data;
export const fetchBallot = (meetingId: string) => apiGet<Ballot>(`/strata/meetings/${seg(meetingId)}/ballot`);
/** 409 VOTING_CLOSED unless the meeting and motion are open; 403 NOT_ELIGIBLE / PROXY_HOLDS_VOTE. */
export const castVote = (motionId: string, lotId: string, choice: VoteChoice) =>
  apiSend<{ motionId: string; lotId: string; choice: VoteChoice; changed: boolean }>('POST', `/strata/motions/${seg(motionId)}/votes`, { lotId, choice });

export const MEETING_TYPE_TEXT: Record<VoterMeeting['type'], string> = { agm: 'Annual general meeting', egm: 'Extraordinary general meeting', committee: 'Committee meeting' };

// ---- documents ---------------------------------------------------------------------------------------------------------

export interface PortalDocument {
  id: string;
  title: string;
  kind: string;
  mime: string;
  sizeBytes: number;
  visibility: string;
  scanStatus: string;
  createdAt: string;
}

/** document.read; the API filters to what the caller may see. */
export const fetchDocuments = async (entityType: 'scheme' | 'lot', entityId: string) => (await apiGet<{ data: PortalDocument[] }>('/documents', { entityType, entityId })).data;
export const documentDownloadUrl = (id: string) => apiGet<{ url: string; expiresAt: string }>(`/documents/${seg(id)}/download`);

/** 1536 -> "1.5 KB". */
export function sizeText(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// ---- approvals ---------------------------------------------------------------------------------------------------------

export interface ApprovalRequest {
  id: string;
  subjectType: string;
  subjectId: string;
  title: string;
  amount: Money;
  status: string;
  comment: string | null;
  expiresAt: string | null;
  createdAt: string;
}

/** Pending requests the caller may decide (mine=true). */
export const fetchMyPendingApprovals = async () => (await apiGet<{ data: ApprovalRequest[] }>('/approvals', { status: 'pending', mine: 'true' })).data;
export const decideApproval = (id: string, decision: 'approve' | 'reject', comment?: string) => apiSend<unknown>('POST', `/approvals/${seg(id)}/decision`, comment ? { decision, comment } : { decision });
