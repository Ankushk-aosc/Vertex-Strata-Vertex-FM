export interface PortalSummary {
  schemeId: string;
  schemeName: string;
  lotId: string;
  lotNumber: number;
  unitLabel: string;
  outstandingBalanceCents: number;
  nextDueDate: string;
  nextDueAmountCents: number;
  adminFundCashCents: number;
  capitalWorksFundCashCents: number;
  bankBalanceCents: number;
  investmentsCents: number;
  schemeArrearsCents: number;
  pendingApprovalsCount: number;
}

export interface SyncQueueItem {
  id: string;
  clientEventId: string;
  action: string;
  payload: any;
  timestamp: string;
  retryCount: number;
  status: 'pending' | 'syncing' | 'failed';
  error?: string;
}
