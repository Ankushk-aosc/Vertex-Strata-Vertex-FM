/**
 * Document service (VX-008; COMMON_SERVICES.md "Documents"): presigned upload → complete → AV scan + type/size/hash
 * checks → promote to the clean bucket → authorized 5-minute signed download.
 *
 * The scan runs outside the tenant transaction (object storage and clamd I/O), with short transactions to read the
 * record and to write the verdict. Verdicts: clean | infected | failed (type, size or hash mismatch) — only clean
 * documents are ever served.
 */
import { createHash, randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { AppConfig } from '../../config';
import { APP_CONFIG } from '../../core/config.module';
import { TenantTransaction } from '../../core/database';
import { AppError, Errors } from '../../core/errors';
import { type Principal, currentContext } from '../../core/request-context';
import { ChangeRecorder } from '../../events/outbox.service';
import { ClamdScanner, type VirusScanner } from './clamav';
import { DEFAULT_VISIBILITY, DocumentAccess } from './document-access';
import { MAX_UPLOAD_BYTES, checkFileType, isInlineImage } from './file-type';
import { ObjectStorage, SIGNED_URL_SECONDS } from './object-storage';

export const VIRUS_SCANNER = Symbol('VIRUS_SCANNER');

/** Entity types a document may be linked to (checked to exist in the tenant before linking). */
const LINKABLE: Record<string, string> = {
  scheme: 'strata.schemes',
  lot: 'strata.lots',
  property: 'fm.properties',
  asset: 'fm.assets',
  supplier: 'common.suppliers',
  contact: 'platform.contacts',
  work_order: 'fm.work_orders',
};

export interface UploadInput {
  title: string;
  kind: string;
  mime: string;
  sizeBytes: number;
  sha256: string;
  visibility?: string;
  links?: Array<{ entityType: string; entityId: string }>;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;

export const documentDto = (r: Row) => ({
  id: r.id,
  title: r.title,
  kind: r.kind,
  mime: r.mime,
  sizeBytes: Number(r.size_bytes),
  visibility: r.visibility,
  scanStatus: r.scan_status,
  createdAt: r.created_at,
});

@Injectable()
export class DocumentsService {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly changes: ChangeRecorder,
    private readonly storage: ObjectStorage,
    @Inject(VIRUS_SCANNER) private readonly scanner: VirusScanner,
  ) {}

  private principal(): Principal {
    const p = currentContext()?.principal;
    if (!p) throw Errors.unauthenticated();
    return p;
  }

  async initUpload(input: UploadInput) {
    const tx = this.tenantTx.current();
    const tenantId = this.tenantTx.currentTenantId();
    for (const [i, l] of (input.links ?? []).entries()) {
      const table = LINKABLE[l.entityType];
      if (!table) throw Errors.validation([{ path: `/links/${i}/entityType`, code: 'UNSUPPORTED', message: `cannot link to ${l.entityType}` }]);
      const found = await tx.selectFrom(table).select('id').where('id', '=', l.entityId).executeTakeFirst();
      if (!found) throw Errors.validation([{ path: `/links/${i}/entityId`, code: 'NOT_FOUND', message: 'linked record not found' }]);
    }
    const visibility = input.visibility ?? DEFAULT_VISIBILITY[input.kind] ?? 'staff';
    // BRD SF-04: links within the caller's reach; technicians, contractors and FM clients only to their own jobs.
    await new DocumentAccess(tx, this.principal()).assertCanWrite(input.links ?? [], visibility);
    const id = randomUUID();
    const key = `tenants/${tenantId}/documents/${id}/v1`;
    const row = await tx
      .insertInto('platform.documents')
      .values({ id, tenant_id: tenantId, kind: input.kind, title: input.title, mime: input.mime, size_bytes: input.sizeBytes, sha256: input.sha256, storage_key: key, visibility, uploaded_by: this.principal().actorId })
      .returningAll()
      .executeTakeFirstOrThrow();
    if (input.links?.length) {
      await tx.insertInto('platform.document_links').values(input.links.map((l) => ({ tenant_id: tenantId, document_id: id, entity_type: l.entityType, entity_id: l.entityId }))).execute();
    }
    await this.changes.record(tx, { action: 'document.created', entityType: 'document', entityId: id, after: documentDto(row) }, { type: 'document.created', subject: { type: 'document', id }, data: { documentId: id, kind: input.kind } });
    const uploadUrl = await this.storage.uploadUrl(key, input.mime, input.sizeBytes);
    return { document: documentDto(row), uploadUrl, expiresAt: new Date(Date.now() + SIGNED_URL_SECONDS * 1000).toISOString() };
  }

  /** The client calls this after its PUT. The object must be in quarantine; the scan is queued via the outbox. */
  async complete(id: string) {
    const tx = this.tenantTx.current();
    const doc = await this.get(id, { forWrite: true });
    if (doc.scan_status !== 'pending') throw new AppError(409, 'INVALID_STATE_TRANSITION', { detail: `The document is already ${doc.scan_status}` });
    const obj = await this.storage.exists(this.storage.quarantine, doc.storage_key);
    if (!obj) throw new AppError(409, 'UPLOAD_MISSING', { detail: 'Nothing has been uploaded to the upload URL yet' });
    await this.changes.record(tx, { action: 'document.uploaded', entityType: 'document', entityId: id }, { type: 'document.uploaded', subject: { type: 'document', id }, data: { documentId: id } });
    return documentDto(doc);
  }

  private async get(id: string, opts: { forWrite?: boolean } = {}) {
    const tx = this.tenantTx.current();
    const doc = await tx.selectFrom('platform.documents').selectAll().where('id', '=', id).where('deleted_at', 'is', null).executeTakeFirst();
    if (!doc) throw Errors.notFound();
    const access = new DocumentAccess(tx, this.principal());
    if (!(await access.canRead(doc as never))) throw Errors.notFound();
    if (opts.forWrite && doc.uploaded_by !== this.principal().actorId && !access.isStaff) throw Errors.notFound(); // staff here already passed the reach check
    return doc as Row;
  }

  async metadata(id: string) {
    return documentDto(await this.get(id));
  }

  /** 5-minute signed URL, only for clean documents the caller may read (DOC-01..05, SEC-10). */
  async download(id: string) {
    const doc = await this.get(id);
    if (doc.scan_status === 'pending') throw new AppError(409, 'DOCUMENT_NOT_READY', { detail: 'The document is still being scanned' });
    if (doc.scan_status !== 'clean') throw new AppError(409, 'DOCUMENT_REJECTED', { detail: 'The document failed the security scan and cannot be downloaded' });
    const url = await this.storage.downloadUrl(doc.storage_key, doc.title, isInlineImage(doc.mime));
    await this.changes.record(this.tenantTx.current(), { action: 'document.downloaded', entityType: 'document', entityId: id }, { type: 'document.downloaded', subject: { type: 'document', id }, data: { documentId: id } });
    return { url, expiresAt: new Date(Date.now() + SIGNED_URL_SECONDS * 1000).toISOString() };
  }

  async list(entityType: string, entityId: string) {
    const tx = this.tenantTx.current();
    const rows = await tx
      .selectFrom('platform.documents as d')
      .innerJoin('platform.document_links as l', 'l.document_id', 'd.id')
      .selectAll('d')
      .where('l.entity_type', '=', entityType)
      .where('l.entity_id', '=', entityId)
      .where('d.deleted_at', 'is', null)
      .orderBy('d.created_at', 'desc')
      .limit(200)
      .execute();
    const access = new DocumentAccess(tx, this.principal());
    const visible: Row[] = [];
    for (const r of rows) if (await access.canRead(r as never)) visible.push(r);
    return visible.map(documentDto);
  }

  /**
   * Scans one uploaded document (the worker's handler for document.uploaded). Idempotent: only a pending document
   * with its object in quarantine is processed.
   */
  async scan(tenantId: string, id: string): Promise<'clean' | 'infected' | 'failed' | 'skipped'> {
    const doc = await this.tenantTx.run((tx) => tx.selectFrom('platform.documents').selectAll().where('id', '=', id).executeTakeFirst(), { tenantId });
    if (!doc || doc.scan_status !== 'pending') return 'skipped';
    let verdict: 'clean' | 'infected' | 'failed';
    let reason: string | undefined;
    try {
      const data = await this.storage.read(this.storage.quarantine, doc.storage_key, MAX_UPLOAD_BYTES);
      const av = await this.scanner.scan(data);
      if (!av.clean) {
        verdict = 'infected';
        reason = av.signature;
      } else if (data.length !== Number(doc.size_bytes)) {
        verdict = 'failed';
        reason = 'size does not match the declared size';
      } else if (createHash('sha256').update(data).digest('hex') !== doc.sha256) {
        verdict = 'failed';
        reason = 'sha256 does not match the declared hash';
      } else {
        const type = checkFileType(data, doc.mime);
        verdict = type.ok ? 'clean' : 'failed';
        if (!type.ok) reason = type.reason;
      }
      if (verdict === 'clean') await this.storage.promote(doc.storage_key);
    } catch (e) {
      // Too large, unreadable or scanner down: never serve it. A retry needs a new upload.
      verdict = 'failed';
      reason = e instanceof Error ? e.message : String(e);
    }
    await this.tenantTx.run(
      async (tx) => {
        await tx.updateTable('platform.documents').set({ scan_status: verdict }).where('id', '=', id).where('scan_status', '=', 'pending').execute();
        await this.changes.record(
          tx,
          { action: 'document.scanned', entityType: 'document', entityId: id, actorType: 'system', after: { scanStatus: verdict, reason } },
          { type: 'document.scanned', subject: { type: 'document', id }, data: { documentId: id, scanStatus: verdict, kind: doc.kind } },
        );
      },
      { tenantId },
    );
    return verdict;
  }
}

/** Default scanner bound to clamd at CLAMAV_HOST. */
export const virusScannerProvider = {
  provide: VIRUS_SCANNER,
  inject: [APP_CONFIG],
  useFactory: (config: AppConfig): VirusScanner => new ClamdScanner(config.CLAMAV_HOST),
};
