import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { APP_CONFIG } from './config.module';
import { AppError } from './errors';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12; // Standard 96-bit IV for GCM
const TAG_LENGTH = 16; // 128-bit authentication tag

function deriveKey(rawKey: string | Buffer): Buffer {
  const key = Buffer.isBuffer(rawKey) ? rawKey : Buffer.from(rawKey, 'utf8');
  if (key.length !== 32) throw new Error('Encryption key must be exactly 32 bytes');
  return key;
}

/**
 * Encrypts data using AES-256-GCM.
 * Output binary format: [12-byte IV][16-byte Auth Tag][Ciphertext]
 */
export function encrypt(plaintext: string | Buffer, rawKey: string | Buffer): Buffer {
  const key = deriveKey(rawKey);
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  
  const inputBuffer = typeof plaintext === 'string' ? Buffer.from(plaintext, 'utf8') : plaintext;
  const ciphertext = Buffer.concat([cipher.update(inputBuffer), cipher.final()]);
  const tag = cipher.getAuthTag();

  return Buffer.concat([iv, tag, ciphertext]);
}

/**
 * Decrypts a buffer encrypted with AES-256-GCM.
 * Input binary format: [12-byte IV][16-byte Auth Tag][Ciphertext]
 */
export function decrypt(encryptedBuffer: Buffer, rawKey: string | Buffer): Buffer {
  if (encryptedBuffer.length < IV_LENGTH + TAG_LENGTH) {
    throw new AppError(500, 'INVALID_CIPHERTEXT', { detail: 'Ciphertext buffer is too short' });
  }

  const key = deriveKey(rawKey);
  const iv = encryptedBuffer.subarray(0, IV_LENGTH);
  const tag = encryptedBuffer.subarray(IV_LENGTH, IV_LENGTH + TAG_LENGTH);
  const ciphertext = encryptedBuffer.subarray(IV_LENGTH + TAG_LENGTH);

  try {
    const decipher = createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } catch {
    throw new AppError(500, 'DECRYPTION_FAILED', { detail: 'Failed to decrypt ciphertext or authentication tag mismatch' });
  }
}

/**
 * Decrypts a buffer to UTF-8 string.
 */
export function decryptToString(encryptedBuffer: Buffer, rawKey: string | Buffer): string {
  return decrypt(encryptedBuffer, rawKey).toString('utf8');
}

/**
 * Masks a sensitive string like an account number, showing only the last N characters.
 */
export function maskSensitive(value: string, visibleLastDigits = 4): { last4: string; masked: string } {
  const trimmed = value.trim();
  const last4 = trimmed.slice(-visibleLastDigits);
  const masked = '*'.repeat(Math.max(0, trimmed.length - visibleLastDigits)) + last4;
  return { last4, masked };
}

@Injectable()
export class EncryptionService {
  private readonly defaultKey: string;

  constructor(@Optional() @Inject(APP_CONFIG) config?: Record<string, unknown>) {
    this.defaultKey = (config?.['ENCRYPTION_KEY'] as string) ?? (process.env.NODE_ENV === 'production' ? '' : 'dev-only-0123456789abcdef0123456');
    if (!this.defaultKey) throw new Error('ENCRYPTION_KEY is required');
  }

  encrypt(plaintext: string | Buffer, key?: string | Buffer): Buffer {
    return encrypt(plaintext, key ?? this.defaultKey);
  }

  decrypt(encryptedBuffer: Buffer, key?: string | Buffer): Buffer {
    return decrypt(encryptedBuffer, key ?? this.defaultKey);
  }

  decryptToString(encryptedBuffer: Buffer, key?: string | Buffer): string {
    return decryptToString(encryptedBuffer, key ?? this.defaultKey);
  }

  mask(accountNumber: string, visibleLastDigits = 4) {
    return maskSensitive(accountNumber, visibleLastDigits);
  }
}
