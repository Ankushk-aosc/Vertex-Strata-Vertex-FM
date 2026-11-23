import { describe, expect, it } from 'vitest';
import { decrypt, decryptToString, encrypt, maskSensitive } from './encryption';

describe('AES-256-GCM Encryption (DATA_GOVERNANCE.md)', () => {
  const testKey = '0123456789abcdef0123456789abcdef'; // 32 chars = 256 bits

  it('round-trips string encryption and decryption', () => {
    const original = '123456789012'; // Sensitive bank account number
    const encrypted = encrypt(original, testKey);

    expect(encrypted.length).toBeGreaterThan(28); // 12 IV + 16 Tag + data
    expect(encrypted.toString('utf8')).not.toContain(original);

    const decrypted = decryptToString(encrypted, testKey);
    expect(decrypted).toBe(original);
  });

  it('round-trips binary buffer encryption and decryption', () => {
    const original = Buffer.from([1, 2, 3, 4, 5, 255, 0, 128]);
    const encrypted = encrypt(original, testKey);
    const decrypted = decrypt(encrypted, testKey);

    expect(decrypted).toEqual(original);
  });

  it('generates different ciphertexts for the same plaintext due to random IV', () => {
    const original = 'bank-secret-999';
    const enc1 = encrypt(original, testKey);
    const enc2 = encrypt(original, testKey);

    expect(enc1).not.toEqual(enc2);
    expect(decryptToString(enc1, testKey)).toBe(original);
    expect(decryptToString(enc2, testKey)).toBe(original);
  });

  it('fails decryption when ciphertext or tag is tampered', () => {
    const original = 'secret-financial-data';
    const encrypted = encrypt(original, testKey);

    // Tamper with a byte in ciphertext
    encrypted[encrypted.length - 1]! ^= 0xff;

    expect(() => decrypt(encrypted, testKey)).toThrowError(/Failed to decrypt/);
  });

  it('fails decryption when an invalid key is provided', () => {
    const original = 'secret-data';
    const encrypted = encrypt(original, testKey);
    const wrongKey = 'different-key-012345678901234567';

    expect(() => decrypt(encrypted, wrongKey)).toThrowError(/Failed to decrypt/);
  });

  it('correctly masks account numbers exposing only last 4 digits', () => {
    expect(maskSensitive('1234567890')).toEqual({
      last4: '7890',
      masked: '******7890',
    });

    expect(maskSensitive('9876')).toEqual({
      last4: '9876',
      masked: '9876',
    });
  });
});
