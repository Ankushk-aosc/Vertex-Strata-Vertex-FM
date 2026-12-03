import React, { useEffect, useMemo, useState } from 'react';
import { Download, FileText, RefreshCw, Search, Upload, X } from 'lucide-react';
import { useCan } from '../../lib/myPermissions';
import { ApiProblemError, problemText } from '../../lib/apiClient';
import { fetchPropertyOptions, type PropertyOption } from '../../lib/fmApi';
import {
  DOCUMENT_KINDS,
  KIND_TEXT,
  SCAN_TEXT,
  VISIBILITY_TEXT,
  fetchDocuments,
  fetchDownloadUrl,
  fileProblem,
  sizeText,
  uploadDocument,
  type ApiDocument,
  type DocumentKind,
} from '../../lib/documentsApi';

const card = 'bg-white rounded-xl border border-[#E5EEF5] p-5 shadow-[0_1px_3px_rgba(8,41,74,0.03)]';
const input = 'w-full px-2.5 py-1.5 bg-white border border-[#D5E5F2] rounded-lg text-xs text-[#102747] focus:outline-none focus:ring-1 focus:ring-[#00B5A4]';
const labelCls = 'block text-[11px] font-bold text-[#334B68] mb-1';
const primary = 'bg-[#00B5A4] hover:bg-[#009B8C] text-white font-bold text-xs px-3.5 py-2 rounded-xl flex items-center gap-2 shrink-0 disabled:opacity-50 disabled:cursor-not-allowed';
const secondary = 'px-3.5 py-2 rounded-xl border border-[#D5E5F2] bg-white hover:bg-[#F4F8FC] text-[#102747] font-bold text-xs disabled:opacity-50';
const small = 'px-2 py-1 rounded-lg border border-[#D5E5F2] bg-white hover:bg-[#F4F8FC] text-[#102747] font-bold text-[11px] disabled:opacity-50 inline-flex items-center gap-1';
const th = 'py-2 px-2 text-left text-[11px] font-bold uppercase tracking-wider text-[#102747] whitespace-nowrap';
const td = 'py-2 px-2 text-xs text-[#334B68]';
const SCAN_BADGE: Record<string, string> = {
  clean: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  pending: 'bg-amber-50 text-amber-700 border-amber-200',
  infected: 'bg-rose-50 text-rose-700 border-rose-200',
  failed: 'bg-rose-50 text-rose-700 border-rose-200',
};
/** Who a property document may be shown to (the API also accepts the Strata audiences). */
const FM_VISIBILITY = ['staff', 'client', 'contractor'];

const Alert: React.FC<{ text: string | null }> = ({ text }) =>
  text ? (
    <p role="alert" className="p-2.5 rounded-lg border border-red-200 bg-red-50 text-xs text-red-700 font-medium">
      {text}
    </p>
  ) : null;

const dateText = (iso: string) => (iso ? new Date(iso).toLocaleDateString('en-AU', { day: '2-digit', month: 'short', year: 'numeric' }) : '');

/**
 * Documents linked to a property (GET /documents?entityType=property&entityId=…; document.read). Upload (document.write)
 * registers the file, PUTs it to the presigned URL and completes it; it is downloadable once the scan marks it clean.
 */
export const DocumentsLibrary: React.FC = () => {
  const [properties, setProperties] = useState<PropertyOption[]>([]);
  const [propertyId, setPropertyId] = useState('');
  const [docs, setDocs] = useState<ApiDocument[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [kindFilter, setKindFilter] = useState('all');
  const [tick, setTick] = useState(0);
  const [showUpload, setShowUpload] = useState(false);
  const [downloading, setDownloading] = useState<string | null>(null);
  const { can, loaded } = useCan();
  const canRead = can('document.read');
  const canWrite = can('document.write');

  useEffect(() => {
    if (!canRead) return;
    fetchPropertyOptions()
      .then((s) => {
        setProperties(s);
        setPropertyId((cur) => cur || s[0]?.id || '');
        if (!s.length) setDocs([]);
      })
      .catch((e) => setError(problemText(e, 'The properties could not be loaded.')));
  }, [canRead]);

  useEffect(() => {
    if (!propertyId || !canRead) return;
    let active = true;
    setDocs(null);
    setError(null);
    fetchDocuments('property', propertyId)
      .then((d) => active && setDocs(d))
      .catch((e) => active && setError(problemText(e, 'The documents could not be loaded.')));
    return () => {
      active = false;
    };
  }, [propertyId, tick, canRead]);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (docs ?? []).filter((d) => (kindFilter === 'all' || d.kind === kindFilter) && (!q || d.title.toLowerCase().includes(q)));
  }, [docs, search, kindFilter]);

  const download = async (d: ApiDocument) => {
    setDownloading(d.id);
    setError(null);
    try {
      const { url } = await fetchDownloadUrl(d.id);
      window.open(url, '_blank', 'noopener');
    } catch (e) {
      setError(problemText(e, 'The download link could not be created.'));
    } finally {
      setDownloading(null);
    }
  };

  if (loaded && !canRead) {
    return (
      <div className={card}>
        <h1 className="text-xl font-extrabold text-[#102747]">Documents Library</h1>
        <p role="note" className="text-xs text-[#71849A] mt-2">
          Your role does not include access to documents.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4 font-sans">
      <div className={card}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#F0F5FA]">
          <div>
            <h1 className="text-xl font-extrabold text-[#102747]">Documents Library</h1>
            <p className="text-xs text-[#71849A] mt-0.5">O&M manuals, certificates, warranties and reports filed against each property. New uploads are virus-scanned before anyone can download them.</p>
          </div>
          {canWrite ? (
            <button type="button" className={primary} disabled={!propertyId} onClick={() => setShowUpload(true)}>
              <Upload className="w-4 h-4" /> Upload Document
            </button>
          ) : (
            loaded && (
              <p role="note" className="text-[11px] text-[#71849A]">
                View only: your role cannot upload documents.
              </p>
            )
          )}
        </div>

        <div className="flex flex-wrap items-end gap-3 pt-3">
          <div>
            <label htmlFor="doc-scheme" className={labelCls}>
              Property
            </label>
            <select id="doc-scheme" className={input + ' w-72'} value={propertyId} onChange={(e) => setPropertyId(e.target.value)}>
              {properties.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code ? `${s.name} (${s.code})` : s.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="doc-kind" className={labelCls}>
              Type
            </label>
            <select id="doc-kind" className={input + ' w-40'} value={kindFilter} onChange={(e) => setKindFilter(e.target.value)}>
              <option value="all">All types</option>
              {DOCUMENT_KINDS.map((k) => (
                <option key={k} value={k}>
                  {KIND_TEXT[k]}
                </option>
              ))}
            </select>
          </div>
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-2.5 bottom-2" />
            <input aria-label="Search titles" type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search titles…" className={input + ' pl-8'} />
          </div>
          <button type="button" className={small} onClick={() => setTick((t) => t + 1)} disabled={!propertyId}>
            <RefreshCw className="w-3 h-3" /> Refresh
          </button>
        </div>

        <div className="pt-3 space-y-3">
          <Alert text={error} />
          {notice && (
            <p role="status" className="p-2.5 rounded-lg border border-emerald-200 bg-emerald-50 text-xs text-emerald-800 font-medium">
              {notice}
            </p>
          )}
          {!docs && !error && <p role="status" className="text-xs text-[#334B68]">Loading…</p>}
          {docs && properties.length === 0 && <p className="text-xs text-[#71849A]">No properties are in your reach.</p>}
          {docs && properties.length > 0 && shown.length === 0 && (
            <div className="py-10 text-center text-xs text-[#71849A]">
              <FileText className="w-8 h-8 mx-auto text-slate-300 mb-2" />
              {docs.length === 0 ? 'No documents are filed against this property yet.' : 'No documents match the filters.'}
            </div>
          )}
          {shown.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="border-b border-[#E5EEF5]">
                  <tr>
                    <th className={th}>Title</th>
                    <th className={th}>Type</th>
                    <th className={th}>Visible to</th>
                    <th className={th}>Size</th>
                    <th className={th}>Uploaded</th>
                    <th className={th}>Status</th>
                    <th className={th}>
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0F5FA]">
                  {shown.map((d) => (
                    <tr key={d.id}>
                      <td className={`${td} font-bold text-[#102747]`}>{d.title}</td>
                      <td className={td}>{KIND_TEXT[d.kind] ?? d.kind}</td>
                      <td className={td}>{VISIBILITY_TEXT[d.visibility] ?? d.visibility}</td>
                      <td className={td}>{sizeText(d.sizeBytes)}</td>
                      <td className={td}>{dateText(d.createdAt)}</td>
                      <td className={td}>
                        <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${SCAN_BADGE[d.scanStatus] ?? 'bg-slate-50 text-slate-700 border-slate-200'}`}>{SCAN_TEXT[d.scanStatus] ?? d.scanStatus}</span>
                      </td>
                      <td className={`${td} text-right`}>
                        {d.scanStatus === 'clean' && (
                          <button type="button" className={small} disabled={downloading === d.id} onClick={() => download(d)} aria-label={`Download ${d.title}`}>
                            <Download className="w-3 h-3" /> Download
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {showUpload && propertyId && (
        <UploadModal
          propertyId={propertyId}
          propertyName={properties.find((s) => s.id === propertyId)?.name ?? ''}
          onClose={() => setShowUpload(false)}
          onDone={(d) => {
            setShowUpload(false);
            setNotice(`"${d.title}" uploaded. It can be downloaded once the security scan finishes; use Refresh to check.`);
            setTick((t) => t + 1);
          }}
        />
      )}
    </div>
  );
};

const UploadModal: React.FC<{ propertyId: string; propertyName: string; onClose: () => void; onDone: (d: ApiDocument) => void }> = ({ propertyId, propertyName, onClose, onDone }) => {
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<DocumentKind>('report');
  const [visibility, setVisibility] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return setError('Choose a file.');
    const problem = fileProblem(file);
    if (problem) return setError(problem);
    setBusy(true);
    setError(null);
    try {
      const doc = await uploadDocument(file, { title: title.trim() || file.name, kind, visibility: visibility || undefined, links: [{ entityType: 'property', entityId: propertyId }] });
      onDone(doc);
    } catch (err) {
      setError(err instanceof ApiProblemError ? problemText(err, 'The document could not be uploaded.') : err instanceof Error ? err.message : 'The document could not be uploaded.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#08294A]/50 p-4" role="dialog" aria-modal="true" aria-label="Upload document">
      <form onSubmit={submit} className="w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-[#E5EEF5]">
        <div className="flex items-center justify-between px-5 py-3 border-b border-[#F0F5FA]">
          <h3 className="text-sm font-bold text-[#102747]">Upload document to {propertyName}</h3>
          <button type="button" onClick={onClose} aria-label="Close" className="text-slate-400 hover:text-slate-600 p-1">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 space-y-3 text-xs">
          <Alert text={error} />
          <div>
            <label htmlFor="up-file" className={labelCls}>
              File (PDF, PNG, JPEG, DOCX, XLSX or CSV, up to 25 MB)
            </label>
            <input
              id="up-file"
              type="file"
              accept=".pdf,.png,.jpg,.jpeg,.docx,.xlsx,.csv"
              className="text-xs"
              onChange={(e) => {
                const f = e.target.files?.[0] ?? null;
                setFile(f);
                setError(f ? fileProblem(f) : null);
                if (f && !title) setTitle(f.name.replace(/\.[^/.]+$/, ''));
              }}
            />
          </div>
          <div>
            <label htmlFor="up-title" className={labelCls}>
              Title
            </label>
            <input id="up-title" className={input} maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="up-kind" className={labelCls}>
                Type
              </label>
              <select id="up-kind" className={input} value={kind} onChange={(e) => setKind(e.target.value as DocumentKind)}>
                {DOCUMENT_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {KIND_TEXT[k]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="up-vis" className={labelCls}>
                Visible to
              </label>
              <select id="up-vis" className={input} value={visibility} onChange={(e) => setVisibility(e.target.value)}>
                <option value="">Default for this type</option>
                {FM_VISIBILITY.map((v) => (
                  <option key={v} value={v}>
                    {VISIBILITY_TEXT[v]}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
        <div className="flex justify-end gap-2 px-5 py-3 border-t border-[#F0F5FA]">
          <button type="button" className={secondary} onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className={primary} disabled={busy || !file}>
            <Upload className="w-4 h-4" /> {busy ? 'Uploading…' : 'Upload'}
          </button>
        </div>
      </form>
    </div>
  );
};

export default DocumentsLibrary;
