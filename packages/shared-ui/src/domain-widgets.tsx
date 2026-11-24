/**
 * Domain widgets (COMPONENTS.md): LedgerTable (running balance, DR/CR, fund tag, penalty highlight), ApprovalCard
 * (amount, budget remaining bar, approve/reject with comment), DocumentUploader (client-side SHA-256, presigned PUT,
 * progress and scan status) and PhotoCapture (camera input, compress ≤ 2 MB, GPS stamp).
 */
import { useId, useState } from 'react';
import { MoneyText } from './money';
import { StatusBadge } from './status';

export interface LedgerLine {
  date: string;
  type: string;
  fund?: string | null;
  description: string;
  debitCents: number;
  creditCents: number;
  runningBalanceCents: number;
}

export function LedgerTable({ lines, currency = 'AUD', caption = 'Ledger' }: { lines: LedgerLine[]; currency?: string; caption?: string }) {
  return (
    <table className="w-full border-collapse text-sm">
      <caption className="sr-only">{caption}</caption>
      <thead>
        <tr>
          {['Date', 'Type', 'Fund', 'Description', 'Debit', 'Credit', 'Running balance'].map((h, i) => (
            <th key={h} scope="col" className={`border-b border-slate-300 px-2 py-1 font-medium ${i >= 4 ? 'text-right' : 'text-left'}`}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {lines.map((l, i) => (
          <tr key={`${l.date}-${i}`} className={l.type === 'penalty' ? 'bg-amber-50' : ''} data-type={l.type}>
            <td className="px-2 py-1">{l.date}</td>
            <td className="px-2 py-1">{l.type === 'penalty' ? <StatusBadge status="penalty" family="warning" /> : l.type}</td>
            <td className="px-2 py-1">{l.fund ? <span className="rounded bg-slate-100 px-1 text-xs">{l.fund === 'capital_works' ? 'Capital works' : 'Admin'}</span> : ''}</td>
            <td className="px-2 py-1">{l.description}</td>
            <td className="px-2 py-1 text-right">{l.debitCents ? <MoneyText cents={l.debitCents} currency={currency} /> : ''}</td>
            <td className="px-2 py-1 text-right">{l.creditCents ? <MoneyText cents={l.creditCents} currency={currency} /> : ''}</td>
            <td className="px-2 py-1 text-right font-medium">
              <MoneyText cents={l.runningBalanceCents} currency={currency} ledger />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function ApprovalCard({ title, amountCents, budgetCents, spentCents, currency = 'AUD', onDecide }: { title: string; amountCents: number; budgetCents?: number; spentCents?: number; currency?: string; onDecide: (decision: 'approved' | 'rejected', comment: string) => void }) {
  const [comment, setComment] = useState('');
  const commentId = useId();
  const remaining = budgetCents != null ? budgetCents - (spentCents ?? 0) : null;
  const pct = budgetCents ? Math.min(100, Math.round((((spentCents ?? 0) + amountCents) / budgetCents) * 100)) : null;
  return (
    <section aria-label={`Approval: ${title}`} className="rounded border border-slate-300 p-4">
      <h3 className="font-medium">{title}</h3>
      <p className="mt-1 text-lg">
        <MoneyText cents={amountCents} currency={currency} />
      </p>
      {remaining != null && pct != null && (
        <div className="mt-2 text-sm">
          <div role="progressbar" aria-label="Budget used after approval" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} className="h-2 rounded bg-slate-200">
            <div className={`h-2 rounded ${pct >= 100 ? 'bg-red-600' : pct >= 80 ? 'bg-amber-500' : 'bg-green-600'}`} style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-1">
            Budget remaining: <MoneyText cents={remaining} currency={currency} ledger />
          </p>
        </div>
      )}
      <label htmlFor={commentId} className="mt-3 block text-sm">
        Comment
      </label>
      <textarea id={commentId} className="mt-1 block w-full rounded border border-slate-300 px-2 py-1" value={comment} onChange={(e) => setComment(e.target.value)} />
      <div className="mt-3 flex gap-2">
        <button type="button" className="rounded bg-green-700 px-3 py-1 text-white" onClick={() => onDecide('approved', comment)}>
          Approve
        </button>
        <button type="button" disabled={!comment.trim()} className="rounded bg-red-700 px-3 py-1 text-white disabled:opacity-50" onClick={() => onDecide('rejected', comment)}>
          Reject
        </button>
      </div>
    </section>
  );
}

export async function sha256Hex(data: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export interface UploadApi {
  /** POST /documents → { document: { id }, uploadUrl } */
  init(meta: { title: string; mime: string; sizeBytes: number; sha256: string }): Promise<{ documentId: string; uploadUrl: string }>;
  /** PUT to the presigned URL. */
  put(url: string, file: Blob, onProgress?: (pct: number) => void): Promise<void>;
  /** POST /documents/{id}/complete */
  complete(documentId: string): Promise<void>;
}

export function DocumentUploader({ api, accept = '.pdf,.png,.jpg,.jpeg,.docx,.xlsx,.csv', maxBytes = 26_214_400, onUploaded }: { api: UploadApi; accept?: string; maxBytes?: number; onUploaded?: (documentId: string) => void }) {
  const [status, setStatus] = useState<'idle' | 'hashing' | 'uploading' | 'pending' | 'error'>('idle');
  const [progress, setProgress] = useState(0);
  const [message, setMessage] = useState('');
  const inputId = useId();
  return (
    <div>
      <label htmlFor={inputId} className="block text-sm font-medium">
        Upload a document
      </label>
      <input
        id={inputId}
        type="file"
        accept={accept}
        className="mt-1"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          if (file.size > maxBytes) {
            setStatus('error');
            setMessage('The file is larger than 25 MB');
            return;
          }
          try {
            setStatus('hashing');
            const sha256 = await sha256Hex(await file.arrayBuffer());
            const { documentId, uploadUrl } = await api.init({ title: file.name, mime: file.type, sizeBytes: file.size, sha256 });
            setStatus('uploading');
            await api.put(uploadUrl, file, setProgress);
            await api.complete(documentId);
            setStatus('pending');
            setMessage('Uploaded — security scan in progress');
            onUploaded?.(documentId);
          } catch (err) {
            setStatus('error');
            setMessage(err instanceof Error ? err.message : 'Upload failed');
          }
        }}
      />
      <p role="status" aria-live="polite" className="mt-1 text-sm">
        {status === 'hashing' && 'Preparing…'}
        {status === 'uploading' && `Uploading… ${progress}%`}
        {(status === 'pending' || status === 'error') && message}
      </p>
    </div>
  );
}

/** Downscales a JPEG/PNG until it is ≤ maxBytes (canvas re-encode). The GPS fix is returned separately, not in EXIF. */
export async function compressImage(file: Blob, maxBytes = 2 * 1024 * 1024): Promise<Blob> {
  if (file.size <= maxBytes || typeof createImageBitmap !== 'function') return file;
  const bitmap = await createImageBitmap(file);
  let scale = Math.sqrt(maxBytes / file.size);
  for (let i = 0; i < 5; i++) {
    const canvas = new OffscreenCanvas(Math.round(bitmap.width * scale), Math.round(bitmap.height * scale));
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const out = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.8 });
    if (out.size <= maxBytes) return out;
    scale *= 0.8;
  }
  throw new Error('Could not compress the photo below 2 MB');
}

export function PhotoCapture({ onCapture, withGps = true }: { onCapture: (photo: Blob, geo: { lat: number; lng: number; accuracyM: number } | null) => void; withGps?: boolean }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium">
        Take a photo
      </label>
      <input
        id={id}
        type="file"
        accept="image/jpeg,image/png"
        capture="environment"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          const photo = await compressImage(file);
          const geo = withGps && navigator.geolocation ? await new Promise<{ lat: number; lng: number; accuracyM: number } | null>((resolve) => navigator.geolocation.getCurrentPosition((p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracyM: p.coords.accuracy }), () => resolve(null), { timeout: 10_000 })) : null;
          onCapture(photo, geo);
        }}
      />
    </div>
  );
}
