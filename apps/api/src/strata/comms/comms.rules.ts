/**
 * Strata Comms & Wall rules (BACKEND_AUDIT M4; WF-12, BR-ST-21; docs/03-strata/OWNER_PORTAL_AND_COMMS.md). Pure, so
 * they are unit tested apart from the database.
 */

/** Campaign merge fields (OWNER_PORTAL_AND_COMMS.md "Comms campaigns"). Anything else in {{ }} is refused. */
export const MERGE_FIELDS = ['owner.first_name', 'lot.label', 'scheme.name', 'balance.total'] as const;
export type MergeField = (typeof MERGE_FIELDS)[number];
export type MergeValues = Record<MergeField, string>;

const PLACEHOLDER = /\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g;

/** Merge fields in a text that are not supported (validation: "merge fields resolvable", WF-12). */
export function unknownMergeFields(text: string): string[] {
  return [...new Set([...text.matchAll(PLACEHOLDER)].map((m) => m[1]!).filter((f) => !(MERGE_FIELDS as readonly string[]).includes(f)))];
}

/** Fills the merge fields; the rest of the text (line breaks included) is kept as written. */
export function renderCampaign(text: string, values: MergeValues): string {
  return text.replace(PLACEHOLDER, (_, f: string) => values[f as MergeField] ?? '');
}

/** Wall moderation (U-29 PROPOSED): a post reported by this many different members is hidden pending review. */
export const AUTO_HIDE_REPORTS = 3;
export const shouldAutoHide = (distinctReports: number) => distinctReports >= AUTO_HIDE_REPORTS;

/**
 * BR-ST-21: a campaign can be sent only after a test send of what will be sent; any edit clears the test.
 * `testedAt` is null after an edit, so a send needs a test after the last change.
 */
export function canSend(status: 'draft' | 'sent', testedAt: Date | null): { ok: true } | { ok: false; code: 'ALREADY_SENT' | 'TEST_SEND_REQUIRED' } {
  if (status === 'sent') return { ok: false, code: 'ALREADY_SENT' };
  if (!testedAt) return { ok: false, code: 'TEST_SEND_REQUIRED' };
  return { ok: true };
}
