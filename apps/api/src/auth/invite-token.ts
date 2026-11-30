/**
 * Magic-link invite tokens (GAP-02; BACKEND_AUDIT B13).
 *
 * The token is an HMAC of the invite id under a key derived (HKDF) from the server's LOCAL_MASTER_KEY, so the worker can
 * rebuild it to email the link and the token never has to be stored or put in an event. The database keeps only
 * sha256(token) (platform.user_invites.token_hash), as before; acceptance looks the invite up by that hash.
 * Rotating LOCAL_MASTER_KEY invalidates outstanding invites (they expire after 24 h anyway).
 */
import { createHash, createHmac, hkdfSync } from 'node:crypto';

const keys = new Map<string, Buffer>();

function inviteKey(masterKey: string): Buffer {
  let k = keys.get(masterKey);
  if (!k) {
    k = Buffer.from(hkdfSync('sha256', masterKey, 'vertex', 'invite-token-v1', 32));
    keys.set(masterKey, k);
  }
  return k;
}

export function inviteToken(masterKey: string, inviteId: string): string {
  return createHmac('sha256', inviteKey(masterKey)).update(`invite:${inviteId}`).digest('base64url');
}

export const inviteTokenHash = (token: string) => createHash('sha256').update(token).digest('hex');
