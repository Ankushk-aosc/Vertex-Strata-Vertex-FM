import React, { useState } from 'react';
import {
  FileText,
  Upload,
  Search,
  LayoutGrid,
  List,
  Download,
  Eye,
  Lock,
  Globe,
  Users,
  X,
  FolderOpen,
} from 'lucide-react';

interface DocItem {
  id: string;
  title: string;
  scheme: string;
  kind: 'By-Laws' | 'AGM Minutes' | 'Insurance' | 'Financials' | 'Compliance';
  visibility: 'All Owners' | 'Committee Only' | 'Staff Internal';
  uploadedBy: string;
  date: string;
  size: string;
}

const MOCK_DOCS: DocItem[] = [
  { id: 'DOC-901', title: 'Consolidated Registered By-Laws (SP-52891)', scheme: 'SP-52891 Pacific Heights', kind: 'By-Laws', visibility: 'All Owners', uploadedBy: 'Ishika Bhatia', date: '18 Nov 2026', size: '2.4 MB' },
  { id: 'DOC-902', title: '2026 AGM Signed Minutes & Poll Tally', scheme: 'SP-52891 Pacific Heights', kind: 'AGM Minutes', visibility: 'All Owners', uploadedBy: 'Dave Vance', date: '14 Nov 2026', size: '1.1 MB' },
  { id: 'DOC-903', title: 'QBE Building & Public Liability Certificate of Currency', scheme: 'CTS-41920 Aria Victoria', kind: 'Insurance', visibility: 'All Owners', uploadedBy: 'System', date: '02 Nov 2026', size: '840 KB' },
  { id: 'DOC-904', title: 'Annual Fire Safety Statement (AFSS 2026)', scheme: 'SP-52891 Pacific Heights', kind: 'Compliance', visibility: 'Staff Internal', uploadedBy: 'Ishika Bhatia', date: '29 Oct 2026', size: '3.2 MB' },
  { id: 'DOC-905', title: '10-Year Capital Works Fund Plan Draft', scheme: 'SP-77410 Harbourview', kind: 'Financials', visibility: 'Committee Only', uploadedBy: 'Dave Vance', date: '21 Oct 2026', size: '4.6 MB' },
  { id: 'DOC-906', title: 'Q3 2026 Trust Audit Reconciliation Pack', scheme: 'SP-52891 Pacific Heights', kind: 'Financials', visibility: 'Staff Internal', uploadedBy: 'Ishika Bhatia', date: '15 Oct 2026', size: '5.1 MB' },
];

export const DocumentsLibrary: React.FC = () => {
  const [docs, setDocs] = useState<DocItem[]>(MOCK_DOCS);
  const [view, setView] = useState<'grid' | 'list'>('list');
  const [search, setSearch] = useState('');
  const [kindFilter, setKindFilter] = useState<string>('All');
  const [previewDoc, setPreviewDoc] = useState<DocItem | null>(null);
  const [showUpload, setShowUpload] = useState(false);

  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadScheme, setUploadScheme] = useState('SP-52891 Pacific Heights');
  const [uploadKind, setUploadKind] = useState<DocItem['kind']>('Compliance');
  const [uploadVisibility, setUploadVisibility] = useState<DocItem['visibility']>('All Owners');
  const [selectedFile, setSelectedFile] = useState<{ name: string; size: string } | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const kb = Math.round(file.size / 1024);
    const sizeLabel = kb >= 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${Math.max(kb, 1)} KB`;
    setSelectedFile({ name: file.name, size: sizeLabel });
    if (!uploadTitle) {
      setUploadTitle(file.name.replace(/\.[^/.]+$/, ''));
    }
  };

  const handleUploadSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const title = uploadTitle.trim() || selectedFile?.name || 'New Statutory Document';
    const newDoc: DocItem = {
      id: `DOC-${901 + docs.length}`,
      title,
      scheme: uploadScheme,
      kind: uploadKind,
      visibility: uploadVisibility,
      uploadedBy: 'Ishika Bhatia',
      date: new Date().toLocaleDateString('en-AU', { day: '2-digit', month: 'short', year: 'numeric' }),
      size: selectedFile?.size || '1.2 MB',
    };
    setDocs((prev) => [newDoc, ...prev]);
    setUploadTitle('');
    setSelectedFile(null);
    setShowUpload(false);
  };

  const filtered = docs.filter((d) => {
    const matchesKind = kindFilter === 'All' || d.kind === kindFilter;
    const matchesSearch =
      d.title.toLowerCase().includes(search.toLowerCase()) ||
      d.scheme.toLowerCase().includes(search.toLowerCase());
    return matchesKind && matchesSearch;
  });

  const renderVisibilityBadge = (vis: DocItem['visibility']) => {
    if (vis === 'All Owners') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
          <Globe className="w-3 h-3" /> {vis}
        </span>
      );
    }
    if (vis === 'Committee Only') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-50 text-purple-700 border border-purple-200">
          <Users className="w-3 h-3" /> {vis}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
        <Lock className="w-3 h-3" /> {vis}
      </span>
    );
  };

  return (
    <div className="space-y-5 font-sans">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-[#102747]">Documents Library</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Central statutory document repository with scheme ACL visibility controls.
          </p>
        </div>
        <button
          onClick={() => setShowUpload(true)}
          className="px-4 py-2 bg-[#00B5A4] hover:bg-[#008F87] text-white rounded-xl text-xs font-bold flex items-center gap-2 shadow-xs cursor-pointer self-start sm:self-auto"
        >
          <Upload className="w-4 h-4" />
          Upload Document
        </button>
      </div>

      {/* Filter & View Bar */}
      <div className="bg-white p-3.5 rounded-xl border border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search title or scheme..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:border-[#00B5A4] text-[#102747]"
            />
          </div>
          {['All', 'By-Laws', 'AGM Minutes', 'Insurance', 'Financials', 'Compliance'].map((k) => (
            <button
              key={k}
              onClick={() => setKindFilter(k)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                kindFilter === k
                  ? 'bg-[#08294A] text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {k}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg self-end md:self-auto">
          <button
            onClick={() => setView('list')}
            className={`p-1.5 rounded-md cursor-pointer ${
              view === 'list' ? 'bg-white text-[#102747] shadow-2xs' : 'text-slate-500'
            }`}
            title="List view"
          >
            <List className="w-4 h-4" />
          </button>
          <button
            onClick={() => setView('grid')}
            className={`p-1.5 rounded-md cursor-pointer ${
              view === 'grid' ? 'bg-white text-[#102747] shadow-2xs' : 'text-slate-500'
            }`}
            title="Grid view"
          >
            <LayoutGrid className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Content */}
      {view === 'list' ? (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                  <th className="py-3 px-4">Document</th>
                  <th className="py-3 px-4">Scheme</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Visibility</th>
                  <th className="py-3 px-4">Uploaded</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filtered.map((doc) => (
                  <tr key={doc.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-lg bg-[#DDF5F4] text-[#008F87] flex items-center justify-center shrink-0">
                          <FileText className="w-4 h-4" />
                        </div>
                        <div>
                          <div className="font-bold text-[#102747]">{doc.title}</div>
                          <div className="text-[11px] text-slate-400 font-mono">
                            {doc.id} · {doc.size}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-[#102747] font-medium">{doc.scheme}</td>
                    <td className="py-3 px-4">
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px] font-semibold">
                        {doc.kind}
                      </span>
                    </td>
                    <td className="py-3 px-4">{renderVisibilityBadge(doc.visibility)}</td>
                    <td className="py-3 px-4 text-slate-500">
                      <div>{doc.date}</div>
                      <div className="text-[10px] text-slate-400">by {doc.uploadedBy}</div>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          onClick={() => setPreviewDoc(doc)}
                          className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600 cursor-pointer"
                          title="Preview"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => alert(`Downloading ${doc.title}`)}
                          className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600 cursor-pointer"
                          title="Download"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((doc) => (
            <div
              key={doc.id}
              className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col justify-between gap-4 hover:border-[#00B5A4] transition"
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="w-9 h-9 rounded-xl bg-[#DDF5F4] text-[#008F87] flex items-center justify-center">
                    <FolderOpen className="w-4 h-4" />
                  </div>
                  {renderVisibilityBadge(doc.visibility)}
                </div>
                <h3 className="text-xs font-extrabold text-[#102747] leading-snug">{doc.title}</h3>
                <p className="text-[11px] text-slate-500">{doc.scheme}</p>
              </div>
              <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
                <span>
                  {doc.date} · {doc.size}
                </span>
                <button
                  onClick={() => setPreviewDoc(doc)}
                  className="text-[#008F87] font-bold hover:underline cursor-pointer"
                >
                  Preview
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Preview Modal */}
      {previewDoc && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-xl overflow-hidden shadow-xl">
            <div className="p-4 bg-[#08294A] text-white flex items-center justify-between">
              <div>
                <div className="text-[10px] uppercase text-[#68E0D6] font-bold">{previewDoc.kind}</div>
                <h3 className="text-sm font-extrabold">{previewDoc.title}</h3>
              </div>
              <button onClick={() => setPreviewDoc(null)} className="text-white/70 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 bg-slate-50 text-center space-y-3">
              <div className="h-64 rounded-xl border-2 border-dashed border-slate-300 bg-white flex flex-col items-center justify-center p-6">
                <FileText className="w-10 h-10 text-[#00B5A4] mb-2" />
                <p className="text-xs font-bold text-[#102747]">{previewDoc.title}</p>
                <p className="text-[11px] text-slate-500 mt-1">
                  PDF Document Preview · {previewDoc.size} · {previewDoc.scheme}
                </p>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  onClick={() => setPreviewDoc(null)}
                  className="px-4 py-2 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-600 cursor-pointer"
                >
                  Close
                </button>
                <button
                  onClick={() => alert(`Downloaded ${previewDoc.title}`)}
                  className="px-4 py-2 rounded-lg bg-[#00B5A4] text-white text-xs font-bold cursor-pointer"
                >
                  Download PDF
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Upload Modal */}
      {showUpload && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-md overflow-hidden shadow-xl">
            <div className="p-4 bg-[#08294A] text-white flex items-center justify-between">
              <h3 className="text-sm font-extrabold">Upload Statutory Document</h3>
              <button onClick={() => setShowUpload(false)} className="text-white/70 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleUploadSubmit} className="p-5 space-y-3.5 text-xs">
              <label className="block border-2 border-dashed border-[#00B5A4]/50 bg-[#DDF5F4]/30 hover:bg-[#DDF5F4]/50 transition rounded-xl p-5 text-center cursor-pointer">
                <input
                  type="file"
                  accept=".pdf,.doc,.docx,.png,.jpg,.jpeg"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <Upload className="w-7 h-7 text-[#00B5A4] mx-auto mb-2" />
                {selectedFile ? (
                  <>
                    <p className="font-bold text-[#008F87]">{selectedFile.name}</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">{selectedFile.size} · Ready to upload</p>
                  </>
                ) : (
                  <>
                    <p className="font-bold text-[#102747]">Click to browse or drop PDF, DOCX, or Image</p>
                    <p className="text-[11px] text-slate-500 mt-1">Max 25 MB · Virus scan applied on upload</p>
                  </>
                )}
              </label>

              <div>
                <label className="block font-bold text-[#102747] mb-1">Document Title *</label>
                <input
                  required
                  value={uploadTitle}
                  onChange={(e) => setUploadTitle(e.target.value)}
                  placeholder="e.g. 2026 Annual Fire Safety Statement"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 focus:outline-none focus:border-[#00B5A4] text-[#102747]"
                />
              </div>

              <div>
                <label className="block font-bold text-[#102747] mb-1">Strata Scheme</label>
                <select
                  value={uploadScheme}
                  onChange={(e) => setUploadScheme(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-[#102747]"
                >
                  <option>SP-52891 Pacific Heights</option>
                  <option>CTS-41920 Aria Victoria</option>
                  <option>SP-77410 Harbourview</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#102747] mb-1">Category</label>
                  <select
                    value={uploadKind}
                    onChange={(e) => setUploadKind(e.target.value as DocItem['kind'])}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-[#102747]"
                  >
                    <option value="By-Laws">By-Laws</option>
                    <option value="AGM Minutes">AGM Minutes</option>
                    <option value="Insurance">Insurance</option>
                    <option value="Financials">Financials</option>
                    <option value="Compliance">Compliance</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-[#102747] mb-1">Visibility</label>
                  <select
                    value={uploadVisibility}
                    onChange={(e) => setUploadVisibility(e.target.value as DocItem['visibility'])}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-[#102747]"
                  >
                    <option value="All Owners">All Owners</option>
                    <option value="Committee Only">Committee Only</option>
                    <option value="Staff Internal">Staff Internal</option>
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowUpload(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-slate-600 font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-[#00B5A4] hover:bg-[#008F87] text-white font-bold cursor-pointer"
                >
                  Upload &amp; Tag
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default DocumentsLibrary;
