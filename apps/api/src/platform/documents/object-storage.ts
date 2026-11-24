/**
 * S3-compatible object storage (SeaweedFS locally, S3 when deployed; docs/13-devops/CONFIGURATION.md).
 * Two buckets: quarantine (uploads land here, never served) and docs (clean files only). Keys are tenant-prefixed
 * (TENANCY.md: `tenants/{tenant_id}/…`). Signed URLs expire after 5 minutes (COMMON_SERVICES.md, DOC-06).
 */
import { CopyObjectCommand, DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Inject, Injectable } from '@nestjs/common';
import type { AppConfig } from '../../config';
import { APP_CONFIG } from '../../core/config.module';

export const SIGNED_URL_SECONDS = 300;

@Injectable()
export class ObjectStorage {
  readonly client: S3Client;
  readonly quarantine: string;
  readonly docs: string;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    this.client = new S3Client({
      endpoint: config.S3_ENDPOINT,
      region: config.S3_REGION,
      forcePathStyle: true,
      credentials: config.S3_ACCESS_KEY_ID && config.S3_SECRET_ACCESS_KEY ? { accessKeyId: config.S3_ACCESS_KEY_ID, secretAccessKey: config.S3_SECRET_ACCESS_KEY } : undefined,
    });
    this.quarantine = config.S3_BUCKET_QUARANTINE;
    this.docs = config.S3_BUCKET_DOCS;
  }

  /** Presigned PUT into quarantine. Content-Type and length are part of the signature, so the client cannot swap them. */
  uploadUrl(key: string, mime: string, sizeBytes: number) {
    return getSignedUrl(this.client, new PutObjectCommand({ Bucket: this.quarantine, Key: key, ContentType: mime, ContentLength: sizeBytes }), { expiresIn: SIGNED_URL_SECONDS });
  }

  downloadUrl(key: string, filename: string, inline: boolean) {
    const safe = filename.replace(/[^\w .()-]/g, '_').slice(0, 120) || 'document';
    return getSignedUrl(this.client, new GetObjectCommand({ Bucket: this.docs, Key: key, ResponseContentDisposition: `${inline ? 'inline' : 'attachment'}; filename="${safe}"` }), { expiresIn: SIGNED_URL_SECONDS });
  }

  async exists(bucket: string, key: string): Promise<{ size: number } | null> {
    try {
      const head = await this.client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
      return { size: Number(head.ContentLength ?? 0) };
    } catch (e) {
      if ((e as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode === 404) return null;
      throw e;
    }
  }

  async read(bucket: string, key: string, maxBytes: number): Promise<Buffer> {
    const res = await this.client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
    const chunks: Buffer[] = [];
    let total = 0;
    for await (const chunk of res.Body as AsyncIterable<Uint8Array>) {
      total += chunk.length;
      if (total > maxBytes) throw new Error('object larger than the limit');
      chunks.push(Buffer.from(chunk));
    }
    return Buffer.concat(chunks);
  }

  async promote(key: string) {
    await this.client.send(new CopyObjectCommand({ Bucket: this.docs, Key: key, CopySource: `${this.quarantine}/${encodeURIComponent(key).replace(/%2F/g, '/')}` }));
    await this.client.send(new DeleteObjectCommand({ Bucket: this.quarantine, Key: key }));
  }

  /** Test/seed helper: write bytes straight to quarantine (what a client does with the presigned URL). */
  putQuarantine(key: string, body: Buffer, mime: string) {
    return this.client.send(new PutObjectCommand({ Bucket: this.quarantine, Key: key, Body: body, ContentType: mime }));
  }
}
