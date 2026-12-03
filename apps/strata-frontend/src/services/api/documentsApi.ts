import { apiGet, apiSend } from './vertexApi';

/**
 * Documents (apps/api/src/platform/documents; document.read / document.write). The API lists documents linked to one
 * record (here a scheme). Upload is three steps: POST /documents (metadata + sha256, answers with a 5-minute presigned
 * PUT URL into quarantine), PUT the bytes to that URL, then POST /documents/{id}/complete, which queues the virus and
 * type scan. Only documents the scan marks clean can be downloaded (a 5-minute signed URL).
 */

export const DOCUMENT_KINDS = ['agenda', 'minutes', 'by_law', 'insurance', 'report', 'invoice', 'notice', 'photo', 'certificate', 'plan', 'other'] as const;
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];

export const KIND_TEXT: Record<string, string> = {
  agenda: 'Agenda',
  minutes: 'Minutes',
  by_law: 'By-law',
  insurance: 'Insurance',
  report: 'Report',
  invoice: 'Invoice',
  notice: 'Notice',
  photo: 'Photo',
  certificate: 'Certificate',
  plan: 'Plan',
  other: 'Other',
};

export const VISIBILITY_TEXT: Record<string, string> = {
  staff: 'Staff only',
  committee: 'Committee',
  owners: 'All owners',
  lot_owner: 'Lot owner',
  contractor: 'Contractor',
  client: 'Client',
};

export const SCAN_TEXT: Record<string, string> = { pending: 'Scanning', clean: 'Ready', infected: 'Blocked (virus)', failed: 'Rejected' };

/** The types the API accepts (apps/api/src/platform/documents/file-type.ts) and the 25 MB cap. */
export const ALLOWED_MIME: Record<string, string> = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  csv: 'text/csv',
};
export const MAX_UPLOAD_BYTES = 26_214_400;

export interface ApiDocument {
  id: string;
  title: string;
  kind: string;
  mime: string;
  sizeBytes: number;
  visibility: string;
  /** pending | clean | infected | failed */
  scanStatus: string;
  createdAt: string;
}

export interface UploadMeta {
  title: string;
  kind: DocumentKind;
  /** Omitted: the API's default for the kind. */
  visibility?: string;
  links: Array<{ entityType: string; entityId: string }>;
}

const seg = (id: string) => encodeURIComponent(id);

export async function fetchDocuments(entityType: string, entityId: string): Promise<ApiDocument[]> {
  return (await apiGet<{ data?: ApiDocument[] }>('/documents', { entityType, entityId })).data ?? [];
}

export function fetchDocument(id: string): Promise<ApiDocument> {
  return apiGet<ApiDocument>(`/documents/${seg(id)}`);
}

/** A 5-minute signed URL for a clean document (409 while scanning or when rejected). */
export function fetchDownloadUrl(id: string): Promise<{ url: string; expiresAt: string }> {
  return apiGet(`/documents/${seg(id)}/download`);
}

/** The MIME type the API will accept for this file (by its extension when the browser gives none or another), or null. */
export function mimeFor(file: { name: string; type: string }): string | null {
  const allowed = Object.values(ALLOWED_MIME);
  if (allowed.includes(file.type)) return file.type;
  const ext = file.name.toLowerCase().split('.').pop() ?? '';
  return ALLOWED_MIME[ext] ?? null;
}

/** Why the API would refuse this file before anything is sent, or null when it may be uploaded. */
export function fileProblem(file: { name: string; type: string; size: number }): string | null {
  if (!mimeFor(file)) return 'Only PDF, PNG, JPEG, Word (.docx), Excel (.xlsx) and CSV files can be uploaded.';
  if (file.size <= 0) return 'The file is empty.';
  if (file.size > MAX_UPLOAD_BYTES) return 'The file is larger than 25 MB.';
  return null;
}

export async function sha256Hex(data: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Upload one file: register it, PUT the bytes to the presigned URL, then mark it complete so the scan runs. */
export async function uploadDocument(file: File, meta: UploadMeta): Promise<ApiDocument> {
  const problem = fileProblem(file);
  if (problem) throw new Error(problem);
  const mime = mimeFor(file) as string;
  const bytes = await file.arrayBuffer();
  const sha256 = await sha256Hex(bytes);
  const init = await apiSend<{ document: ApiDocument; uploadUrl: string }>('POST', '/documents', {
    title: meta.title,
    kind: meta.kind,
    mime,
    sizeBytes: file.size,
    sha256,
    ...(meta.visibility ? { visibility: meta.visibility } : {}),
    links: meta.links,
  });
  let put: Response;
  try {
    put = await fetch(init.uploadUrl, { method: 'PUT', headers: { 'Content-Type': mime }, body: bytes });
  } catch {
    throw new Error('Document storage could not be reached, so the file was not uploaded. Try again.');
  }
  if (!put.ok) throw new Error(`The file could not be sent to document storage (${put.status}). Try again.`);
  return apiSend<ApiDocument>('POST', `/documents/${seg(init.document.id)}/complete`);
}

/** "2.4 MB" / "840 KB". */
export function sizeText(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
