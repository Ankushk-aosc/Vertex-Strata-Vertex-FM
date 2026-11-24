/**
 * Supplier compliance status (BR-SUP-01; docs/03-fm/SUPPLIERS_AND_COMPLIANCE.md "Status computation"):
 * for supplier S and context C (trades, property flags, date): required = types applicable to C.
 * compliant  ⇔ every required type has a verified record not expired on the date;
 * expiring   ⇔ compliant and some required record expires within 30 days of the date;
 * otherwise non_compliant. Types without expiry (requires_expiry = false) only need a verified record.
 */
import { addDays } from '@vertex/domain-kit';

export const EXPIRING_WITHIN_DAYS = 30;

export interface ComplianceTypeDef {
  id: string;
  code: string;
  requiresExpiry: boolean;
  minCoverCents: number | null;
  appliesToTrades: string[] | null;
  appliesToPropertyFlags: string[] | null;
}

export interface ComplianceRecordFact {
  typeId: string;
  status: 'pending_review' | 'verified' | 'rejected' | 'expired';
  expiryDate: string | null;
  coverCents: number | null;
}

export interface ComplianceContext {
  trades: string[];
  propertyFlags: string[];
  date: string;
}

export type ComplianceStatus = 'compliant' | 'expiring' | 'non_compliant';

/** A type applies when its trade list (if any) overlaps the supplier's trades and its flag list (if any) overlaps the property's. */
export function requiredTypes(types: ComplianceTypeDef[], ctx: Pick<ComplianceContext, 'trades' | 'propertyFlags'>): ComplianceTypeDef[] {
  return types.filter(
    (t) =>
      (!t.appliesToTrades?.length || t.appliesToTrades.some((x) => ctx.trades.includes(x))) &&
      (!t.appliesToPropertyFlags?.length || t.appliesToPropertyFlags.some((x) => ctx.propertyFlags.includes(x))),
  );
}

export function evaluateCompliance(types: ComplianceTypeDef[], records: ComplianceRecordFact[], ctx: ComplianceContext) {
  const required = requiredTypes(types, ctx);
  const soon = addDays(ctx.date, EXPIRING_WITHIN_DAYS);
  const missing: string[] = [];
  const expiringSoon: string[] = [];
  for (const t of required) {
    const valid = records.filter(
      (r) => r.typeId === t.id && r.status === 'verified' && (!t.requiresExpiry || (r.expiryDate !== null && r.expiryDate >= ctx.date)) && (t.minCoverCents == null || (r.coverCents ?? 0) >= t.minCoverCents),
    );
    if (valid.length === 0) {
      missing.push(t.code);
      continue;
    }
    // The best record decides: the latest expiry.
    const latest = valid.map((r) => r.expiryDate ?? '9999-12-31').sort().at(-1)!;
    if (t.requiresExpiry && latest <= soon) expiringSoon.push(t.code);
  }
  const status: ComplianceStatus = missing.length ? 'non_compliant' : expiringSoon.length ? 'expiring' : 'compliant';
  return { status, required: required.map((t) => t.code), missing, expiringSoon };
}

/** PROPOSED seed (compliance types are UNKNOWN, U-28 / decision D-12). */
export const DEFAULT_COMPLIANCE_TYPES = [
  { code: 'PUBLIC_LIABILITY', name: 'Public liability insurance', requiresExpiry: true, minCoverCents: 2_000_000_000, appliesToTrades: null, appliesToPropertyFlags: null },
  { code: 'WORKERS_COMP', name: "Workers' compensation", requiresExpiry: true, minCoverCents: null, appliesToTrades: null, appliesToPropertyFlags: null },
  { code: 'TRADE_LICENCE', name: 'Trade licence', requiresExpiry: true, minCoverCents: null, appliesToTrades: ['electrical', 'plumbing', 'gas', 'hvac'], appliesToPropertyFlags: null },
  { code: 'WORKING_WITH_CHILDREN', name: 'Working with children check (safeguarding)', requiresExpiry: true, minCoverCents: null, appliesToTrades: null, appliesToPropertyFlags: ['child_safe'] },
  { code: 'SWMS', name: 'Safe work method statement', requiresExpiry: false, minCoverCents: null, appliesToTrades: null, appliesToPropertyFlags: null },
] as const;
