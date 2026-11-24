/**
 * Webhook signatures (docs/10-integrations/AUTHENTICATION.md: HMAC-SHA256 over `timestamp.body`, ±5 min tolerance,
 * constant-time compare, per-provider secret; docs/07-api/WEBHOOKS.md header format `v1=hex(...)`).
 * Providers send `X-Signature-Timestamp` and `X-Signature`; Vertex outbound uses the X-Vertex-* names.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';

export const TOLERANCE_SECONDS = 300;

export function sign(secret: string, timestamp: number, body: string): string {
  return `v1=${createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex')}`;
}

export function verify(secret: string, timestamp: string | undefined, body: string, signature: string | undefined, nowSeconds = Math.floor(Date.now() / 1000)): boolean {
  if (!timestamp || !signature || !/^\d{1,12}$/.test(timestamp)) return false;
  if (Math.abs(nowSeconds - Number(timestamp)) > TOLERANCE_SECONDS) return false;
  const expected = Buffer.from(sign(secret, Number(timestamp), body));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given);
}
