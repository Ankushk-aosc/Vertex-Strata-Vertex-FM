/** BACKEND_AUDIT B13: derived invite tokens, the accept link, and the invite email text. */
import { describe, expect, it } from 'vitest';
import { inviteEmail, inviteLink } from '../platform/notifications/invite-email.consumer';
import { inviteToken, inviteTokenHash } from './invite-token';

const KEY_A = 'a'.repeat(40);
const KEY_B = 'b'.repeat(40);
const ID = '0b9c6f3e-2f5d-4c62-9a1e-6c1d2e3f4a5b';

describe('inviteToken', () => {
  it('is stable for one invite and key, URL-safe, and long enough to accept (≥16)', () => {
    const t = inviteToken(KEY_A, ID);
    expect(inviteToken(KEY_A, ID)).toBe(t);
    expect(t).toMatch(/^[A-Za-z0-9_-]{40,}$/);
  });

  it('differs for another invite or another server key, so it cannot be guessed from the id alone', () => {
    expect(inviteToken(KEY_A, ID)).not.toBe(inviteToken(KEY_A, `${ID.slice(0, -1)}c`));
    expect(inviteToken(KEY_A, ID)).not.toBe(inviteToken(KEY_B, ID));
  });

  it('only its SHA-256 is stored', () => {
    expect(inviteTokenHash('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
});

describe('invite link and email', () => {
  const cfg = { STRATA_APP_URL: 'https://strata.example.com', FM_APP_URL: 'https://fm.example.com' };

  it('links to the app the tenant licenses (Strata first), with the token URL-encoded', () => {
    expect(inviteLink(cfg, ['strata', 'fm'], 'a+b/c')).toBe('https://strata.example.com/invite/accept?token=a%2Bb%2Fc');
    expect(inviteLink(cfg, ['fm'], 't')).toBe('https://fm.example.com/invite/accept?token=t');
    expect(inviteLink(cfg, [], 't')).toBe('https://strata.example.com/invite/accept?token=t');
  });

  it('names the organisation, includes the link and the expiry, and flattens line breaks in the subject', () => {
    const msg = inviteEmail({ name: 'Pat', tenantName: 'Harbour\nStrata', link: 'https://strata.example.com/invite/accept?token=t', expiresAt: new Date('2026-12-01T09:30:00Z') });
    expect(msg.subject).toBe("You're invited to Harbour Strata on Vertex");
    expect(msg.text).toContain('https://strata.example.com/invite/accept?token=t');
    expect(msg.text).toContain('expires on 2026-12-01 09:30 UTC');
  });
});
