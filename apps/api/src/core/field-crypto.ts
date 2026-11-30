/**
 * Field-level envelope encryption (docs/05-architecture/SECURITY_ARCHITECTURE.md: "app-level AES-256-GCM envelope
 * encryption for bank account numbers … (KMS-wrapped data key)"). Each value gets a fresh 256-bit data key; the data
 * key is wrapped with the master key. In the POC the master key is LOCAL_MASTER_KEY (docs/13-devops/CONFIGURATION.md);
 * a KMS-backed wrapper replaces `wrapKey/unwrapKey` in a deployed environment.
 *
 * Layout: version(1) | wrapIv(12) | wrapTag(16) | wrappedKey(32) | iv(12) | tag(16) | ciphertext.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { AppConfig } from '../config';
import { APP_CONFIG } from './config.module';

const VERSION = 1;

/** Full-length GCM tags only: without a pinned length Node accepts a truncated tag (as short as 4 bytes). */
const TAG_LENGTH = 16;

function seal(key: Buffer, plain: Buffer, aad: Buffer) {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key, iv, { authTagLength: TAG_LENGTH });
  c.setAAD(aad);
  const body = Buffer.concat([c.update(plain), c.final()]);
  return { iv, tag: c.getAuthTag(), body };
}

function open(key: Buffer, iv: Buffer, tag: Buffer, body: Buffer, aad: Buffer) {
  if (iv.length !== 12 || tag.length !== TAG_LENGTH) throw new Error('malformed ciphertext');
  const d = createDecipheriv('aes-256-gcm', key, iv, { authTagLength: TAG_LENGTH });
  d.setAAD(aad);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(body), d.final()]);
}

export class FieldCipher {
  private readonly master: Buffer;

  /** `masterKey` is any secret of ≥ 32 characters; it is stretched to 256 bits with SHA-256. */
  constructor(masterKey: string) {
    if (masterKey.length < 32) throw new Error('LOCAL_MASTER_KEY must be at least 32 characters');
    this.master = createHash('sha256').update(masterKey).digest();
  }

  /** `context` (e.g. "strata.bank_accounts:<tenant>") is bound as AAD so ciphertext cannot be moved between records. */
  encrypt(plain: string, context: string): Buffer {
    const aad = Buffer.from(context);
    const dataKey = randomBytes(32);
    const wrapped = seal(this.master, dataKey, aad);
    const sealed = seal(dataKey, Buffer.from(plain, 'utf8'), aad);
    return Buffer.concat([Buffer.from([VERSION]), wrapped.iv, wrapped.tag, wrapped.body, sealed.iv, sealed.tag, sealed.body]);
  }

  decrypt(blob: Buffer, context: string): string {
    if (blob[0] !== VERSION) throw new Error('unsupported ciphertext version');
    if (blob.length < 1 + 12 + TAG_LENGTH + 32 + 12 + TAG_LENGTH) throw new Error('malformed ciphertext');
    const aad = Buffer.from(context);
    let o = 1;
    const take = (n: number) => blob.subarray(o, (o += n));
    const wrapIv = take(12);
    const wrapTag = take(16);
    const wrappedKey = take(32);
    const iv = take(12);
    const tag = take(16);
    const body = blob.subarray(o);
    const dataKey = open(this.master, wrapIv, wrapTag, wrappedKey, aad);
    return open(dataKey, iv, tag, body, aad).toString('utf8');
  }
}

@Injectable()
export class FieldCrypto extends FieldCipher {
  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    super(config.LOCAL_MASTER_KEY);
  }
}

/** Last four digits for display (SEC-21: account numbers appear only as last4 in the API). */
export const last4 = (accountNo: string) => accountNo.replace(/\D/g, '').slice(-4).padStart(4, '0');
