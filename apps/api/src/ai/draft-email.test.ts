import { describe, expect, it } from 'vitest';
import { aiDraftReplySchema, sanitizeDraftReply } from './draft-email';

describe('owner email reply drafts', () => {
  it('rejects client contact IDs and validates the sender email', () => {
    expect(aiDraftReplySchema.safeParse({ sourceEmail: { from: 'owner@example.test', body: 'Balance?' }, contactId: 'client-controlled' }).success).toBe(false);
    expect(aiDraftReplySchema.safeParse({ sourceEmail: { from: 'bad', body: '' } }).success).toBe(false);
  });

  it('rejects HTML, remote links, payment details and overlong output', () => {
    for (const text of ['<img src=x>', 'See https://example.test', 'BSB 123-456 account 12345678', 'a'.repeat(20_001)]) {
      expect(() => sanitizeDraftReply(text)).toThrow();
    }
  });

  it('returns bounded plain text and rejects a blank response', () => {
    expect(sanitizeDraftReply('  Thank you for your email.  ')).toBe('Thank you for your email.');
    expect(() => sanitizeDraftReply(' \n ')).toThrow();
  });
});
