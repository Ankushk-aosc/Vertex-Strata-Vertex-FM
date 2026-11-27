/** BACKEND_AUDIT M2: Strata Works rules (BR-ST-17, committee acceptance, works-order states). */
import { describe, expect, it } from 'vitest';
import { canTransition, needsCommitteeApproval, quotesRequired } from './works.rules';

describe('BR-ST-17 quotes required', () => {
  it('needs two quotes when the estimate is above the threshold, one at or below it', () => {
    expect(quotesRequired(500_001, 100_000)).toBe(2);
    expect(quotesRequired(500_000, 900_000)).toBe(1); // the estimate decides, not the quote
    expect(quotesRequired(100_000, 900_000, 50_000)).toBe(2); // per-scheme threshold
  });
  it('uses the quote total when the request has no estimate', () => {
    expect(quotesRequired(null, 600_000)).toBe(2);
    expect(quotesRequired(null, 400_000)).toBe(1);
  });
});

describe('committee approval on acceptance', () => {
  it('is needed only above the committee threshold', () => {
    expect(needsCommitteeApproval(500_001, 500_000)).toBe(true);
    expect(needsCommitteeApproval(500_000, 500_000)).toBe(false);
  });
});

describe('works-order transitions', () => {
  it('staff follow draft → issued → accepted → completed → invoiced → closed, and may cancel before completion', () => {
    expect(canTransition('draft', 'issued', 'staff')).toBe(true);
    expect(canTransition('issued', 'accepted', 'staff')).toBe(true);
    expect(canTransition('accepted', 'completed', 'staff')).toBe(true);
    expect(canTransition('completed', 'invoiced', 'staff')).toBe(true);
    expect(canTransition('invoiced', 'closed', 'staff')).toBe(true);
    expect(canTransition('accepted', 'cancelled', 'staff')).toBe(true);
    expect(canTransition('completed', 'cancelled', 'staff')).toBe(false);
    expect(canTransition('draft', 'completed', 'staff')).toBe(false);
    expect(canTransition('closed', 'issued', 'staff')).toBe(false);
  });
  it('a contractor only accepts an issued order and completes an accepted one', () => {
    expect(canTransition('issued', 'accepted', 'contractor')).toBe(true);
    expect(canTransition('accepted', 'completed', 'contractor')).toBe(true);
    expect(canTransition('draft', 'issued', 'contractor')).toBe(false);
    expect(canTransition('issued', 'cancelled', 'contractor')).toBe(false);
    expect(canTransition('completed', 'closed', 'contractor')).toBe(false);
  });
});
