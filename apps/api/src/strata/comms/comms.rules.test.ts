/** BACKEND_AUDIT M4: comms merge fields, BR-ST-21 send gate and wall auto-hide. */
import { describe, expect, it } from 'vitest';
import { canSend, renderCampaign, shouldAutoHide, unknownMergeFields } from './comms.rules';

const values = { 'owner.first_name': 'Olive', 'lot.label': 'Unit 3', 'scheme.name': 'Harbour View', 'balance.total': '$120.00' };

describe('merge fields', () => {
  it('fills the supported fields and keeps line breaks', () => {
    expect(renderCampaign('Hi {{owner.first_name}},\n\n{{ lot.label }} at {{scheme.name}} owes {{balance.total}}.', values)).toBe('Hi Olive,\n\nUnit 3 at Harbour View owes $120.00.');
  });
  it('reports unsupported fields once each', () => {
    expect(unknownMergeFields('{{owner.first_name}} {{owner.email}} {{owner.email}} {{levy}}')).toEqual(['owner.email', 'levy']);
    expect(unknownMergeFields('No fields here')).toEqual([]);
  });
});

describe('BR-ST-21 send gate', () => {
  it('needs a test send after the last edit, and sends once', () => {
    expect(canSend('draft', null)).toEqual({ ok: false, code: 'TEST_SEND_REQUIRED' });
    expect(canSend('draft', new Date())).toEqual({ ok: true });
    expect(canSend('sent', new Date())).toEqual({ ok: false, code: 'ALREADY_SENT' });
  });
});

describe('wall auto-hide', () => {
  it('hides a post on its third distinct report', () => {
    expect(shouldAutoHide(2)).toBe(false);
    expect(shouldAutoHide(3)).toBe(true);
  });
});
