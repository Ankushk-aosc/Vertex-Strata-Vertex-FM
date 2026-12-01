import { apiGet, apiSend } from './vertexApi';

/**
 * Owner Portal API client (FE-05). Every read is the signed-in owner's own: the API resolves lots, meetings and walls
 * from the login's contact records, never from ids the screen sends (docs/03-strata/OWNER_PORTAL_AND_COMMS.md).
 * - GET  /portal/home, GET /portal/schemes/{id}/summary, POST /portal/payments/intent (Idempotency-Key)
 * - GET  /strata/lots/{id}/ledger (own lot)
 * - GET  /strata/my-meetings, GET /strata/meetings/{id}/ballot, POST /strata/motions/{id}/votes
 * - GET/POST /strata/schemes/{id}/wall (community wall)
 * - GET  /documents?entityType&entityId, GET /documents/{id}/download
 */

export interface Money {
  amountCents: number;
  currency: string;
}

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

export interface PortalCommittee {
  schemeId: string;
  schemeName: string;
  position: string | null;
  summary: boolean;
}

export interface PortalHome {
  asAt: string;
  currency: string;
  lots: PortalLot[];
  committee: PortalCommittee[];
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

export interface LedgerLine {
  date: string;
  type: string;
  fund: string | null;
  description: string;
  debit: Money;
  credit: Money;
  runningBalance: Money;
}

export interface LotStatement {
  lotId: string;
  from: string | null;
  to: string | null;
  openingBalance: Money;
  closingBalance: Money;
  lines: LedgerLine[];
}

export interface Meeting {
  id: string;
  schemeId: string;
  type: string;
  scheduledAt: string | null;
  mode: string;
  location: string | null;
  videoLink: string | null;
  recordDate: string | null;
  status: string;
}

export type VoteChoice = 'for' | 'against' | 'abstain';

export interface BallotMotion {
  id: string;
  number: number;
  title: string;
  body: string | null;
  resolutionType: string;
  secretBallot: boolean;
  status: string;
  result: Record<string, unknown> | null;
  myVotes: Array<{ lotId: string; choice: VoteChoice | null }>;
}

export interface Ballot {
  meeting: Meeting;
  lots: Array<{ lotId: string; lotNumber: string; viaProxy: boolean }>;
  motions: BallotMotion[];
}

export interface WallPost {
  id: string;
  schemeId: string;
  wall: string;
  authorName: string;
  body: string;
  pinned: boolean;
  createdAt: string;
}

export interface PortalDocument {
  id: string;
  title: string;
  kind: string;
  mime: string;
  sizeBytes: number;
  scanStatus: string;
  createdAt: string;
}

const seg = (id: string) => encodeURIComponent(id);

export const fetchPortalHome = () => apiGet<PortalHome>('/portal/home');

export const fetchSchemeSummary = (schemeId: string) => apiGet<SchemeSummary>(`/portal/schemes/${seg(schemeId)}/summary`);

/** Starts the provider checkout for a lot the caller owns. Keep `idempotencyKey` for the attempt and re-send it on retry. */
export const startPortalPayment = (lotId: string, idempotencyKey: string, chargeIds?: string[]) =>
  apiSend<PaymentIntent>('POST', '/portal/payments/intent', chargeIds?.length ? { lotId, chargeIds } : { lotId }, { idempotencyKey });

export const fetchLotStatement = (lotId: string) => apiGet<LotStatement>(`/strata/lots/${seg(lotId)}/ledger`);

export const fetchMyMeetings = async () => (await apiGet<{ data: Meeting[] }>('/strata/my-meetings')).data;

export const fetchBallot = (meetingId: string) => apiGet<Ballot>(`/strata/meetings/${seg(meetingId)}/ballot`);

export const castVote = (motionId: string, lotId: string, choice: VoteChoice) => apiSend<{ motionId: string; lotId: string; choice: VoteChoice; changed: boolean }>('POST', `/strata/motions/${seg(motionId)}/votes`, { lotId, choice });

export const fetchWall = async (schemeId: string) => (await apiGet<{ data: WallPost[] }>(`/strata/schemes/${seg(schemeId)}/wall`, { wall: 'community' })).data;

export const postToWall = (schemeId: string, body: string) => apiSend<WallPost>('POST', `/strata/schemes/${seg(schemeId)}/wall`, { wall: 'community', body });

export const fetchDocuments = async (entityType: 'scheme' | 'lot', entityId: string) => (await apiGet<{ data: PortalDocument[] }>('/documents', { entityType, entityId })).data;

export const documentDownloadUrl = async (documentId: string) => (await apiGet<{ url: string }>(`/documents/${seg(documentId)}/download`)).url;
