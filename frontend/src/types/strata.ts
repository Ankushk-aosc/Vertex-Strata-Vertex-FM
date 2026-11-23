export type Jurisdiction = 'NSW' | 'VIC' | 'QLD' | 'WA' | 'SA' | 'ACT' | 'TAS' | 'NT';
export type LevyFrequency = 'monthly' | 'quarterly' | 'bi-annual' | 'annual';
export type SchemeStatus = 'active' | 'onboarding' | 'archived';

export interface Scheme {
  id: string;
  name: string;
  registrationNo: string;
  jurisdiction: Jurisdiction;
  address: string;
  lotsCount: number;
  manager: string;
  status: SchemeStatus;
  arrearsTotalCents: number;
  trustCashCents: number;
  capitalWorksCashCents: number;
  adminCashCents: number;
  investmentsCents: number;
  fyStartMonth: number;
  levyFrequency: LevyFrequency;
  firstDueDate: string;
  gstRegistered: boolean;
}

export interface Lot {
  id: string;
  schemeId: string;
  lotNumber: number;
  unitLabel: string;
  floor: string;
  building: string;
  entitlement: number;
  type: 'residential' | 'commercial' | 'parking' | 'utility';
  ownerName: string;
  ownerEmail: string;
  ownerPhone: string;
  balanceCents: number;
  arrearsLevel: 0 | 1 | 2 | 3 | 4;
}

export type LedgerEntryType = 'levy' | 'interest' | 'payment' | 'sundry' | 'recovery_fee';
export type FundType = 'administrative' | 'capital_works' | 'reserve';

export interface LedgerEntry {
  id: string;
  lotId?: string;
  schemeId: string;
  date: string;
  type: LedgerEntryType;
  fund: FundType;
  description: string;
  debitCents: number;
  creditCents: number;
  runningBalanceCents: number;
  isPenalty?: boolean;
}

export interface ArrearsCase {
  id: string;
  schemeId: string;
  schemeName: string;
  lotId: string;
  lotNumber: number;
  unitLabel: string;
  debtorName: string;
  level: 1 | 2 | 3 | 4;
  oldestDueDate: string;
  balanceCents: number;
  status: 'active' | 'on_hold' | 'payment_plan' | 'legal_referral';
  lastAction: string;
  lastActionDate: string;
}

export interface BudgetLine {
  id: string;
  schemeId: string;
  fund: FundType;
  accountCode: string;
  accountName: string;
  amountCents: number;
  priorYearActualCents: number;
  note?: string;
}

export interface LevyRun {
  id: string;
  schemeId: string;
  periodName: string;
  dueDate: string;
  totalLevyCents: number;
  noticesCount: number;
  status: 'draft' | 'preview' | 'issued' | 'completed';
  issuedAt?: string;
}

export interface BankTransaction {
  id: string;
  schemeId: string;
  date: string;
  description: string;
  reference: string;
  amountCents: number; // positive = credit/deposit, negative = debit/payout
  status: 'unmatched' | 'suggested' | 'matched' | 'excluded';
  suggestedMatch?: {
    lotId: string;
    lotNumber: number;
    ownerName: string;
    confidenceScore: number; // 0 to 100
    reason: string;
  };
}

export interface SupplierInvoice {
  id: string;
  invoiceNo: string;
  supplierId: string;
  supplierName: string;
  schemeId: string;
  schemeName: string;
  receivedDate: string;
  invoiceDate: string;
  dueDate: string;
  amountCents: number;
  gstCents: number;
  fund: FundType;
  accountCode: string;
  workOrderId?: string;
  status: 'received' | 'extracted' | 'coded' | 'pending_approval' | 'approved' | 'batched' | 'paid' | 'rejected';
  approver?: string;
  pdfUrl?: string;
  budgetRemainingCents?: number;
  aiConfidence?: number;
}

export interface Meeting {
  id: string;
  schemeId: string;
  schemeName: string;
  type: 'AGM' | 'EGM' | 'Committee';
  title: string;
  datetime: string;
  mode: 'in_person' | 'virtual' | 'hybrid';
  locationOrLink: string;
  recordDate: string;
  quorumPercentage: number;
  status: 'draft' | 'notice_issued' | 'voting_open' | 'in_progress' | 'closed' | 'minutes_published';
  motions: Motion[];
}

export interface Motion {
  id: string;
  meetingId: string;
  number: number;
  title: string;
  body: string;
  resolutionType: 'ordinary' | 'special' | 'unanimous';
  weighting: 'lot_entitlement' | 'one_vote_per_lot';
  secretBallot: boolean;
  votesFor: number;
  votesAgainst: number;
  votesAbstain: number;
  status: 'pending' | 'carried' | 'defeated';
}

export interface Campaign {
  id: string;
  name: string;
  schemeId?: string;
  audienceSize: number;
  channels: ('email' | 'sms' | 'portal')[];
  subject: string;
  body: string;
  status: 'draft' | 'tested' | 'scheduled' | 'sent';
  sentCount: number;
  deliveredPercentage: number;
  updatedAt: string;
}
