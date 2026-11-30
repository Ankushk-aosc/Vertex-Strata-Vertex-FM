import { describe, expect, it } from 'vitest';
import { FieldCipher, last4 } from './field-crypto';

describe('FieldCipher (AES-256-GCM envelope, SECURITY_ARCHITECTURE.md)', () => {
  const c = new FieldCipher('test-master-key-of-at-least-32-characters');

  it('round-trips, never stores the plaintext, and uses a fresh data key per value', () => {
    const a = c.encrypt('12345678', 'ctx');
    const b = c.encrypt('12345678', 'ctx');
    expect(c.decrypt(a, 'ctx')).toBe('12345678');
    expect(a.equals(b)).toBe(false);
    expect(a.includes(Buffer.from('12345678'))).toBe(false);
  });

  it('rejects tampering, a different record context, or another master key', () => {
    const blob = c.encrypt('12345678', 'bank:1');
    const tampered = Buffer.from(blob);
    tampered[tampered.length - 1]! ^= 1;
    expect(() => c.decrypt(tampered, 'bank:1')).toThrow();
    expect(() => c.decrypt(blob, 'bank:2')).toThrow();
    expect(() => new FieldCipher('another-master-key-of-at-least-32-chars').decrypt(blob, 'bank:1')).toThrow();
    expect(() => new FieldCipher('short')).toThrow();
  });

  it('refuses a truncated authentication tag (GCM tag length pinned to 16 bytes; Semgrep gcm-no-tag-length)', () => {
    // An empty value has an empty body, so cutting 12 bytes off the end leaves the first 4 bytes of the real tag.
    // Without a pinned tag length Node accepts a 4-byte GCM tag, which makes forgery far cheaper.
    const blob = c.encrypt('', 'bank:1');
    expect(c.decrypt(blob, 'bank:1')).toBe('');
    expect(() => c.decrypt(blob.subarray(0, blob.length - 12), 'bank:1')).toThrow();
    expect(() => c.decrypt(Buffer.from([1, 2, 3]), 'bank:1')).toThrow();
  });

  it('shows only the last four digits', () => {
    expect(last4('064-000 1234 5678')).toBe('5678');
    expect(last4('12')).toBe('0012');
  });
});
