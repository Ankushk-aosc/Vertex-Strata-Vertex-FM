import React, { useState } from 'react';
import { FileText, Grid, List, Upload, Eye, Shield, X, Search } from 'lucide-react';
import { DocumentUploader } from '../../components/ui/DocumentUploader';
import { cn } from '../../lib/utils';

interface FMDocument {
  id: string;
  title: string;
  category: 'O&M Manual' | 'Compliance Certificate' | 'Warranty' | 'Inspection Report';
  property: string;
  visibility: 'Staff Only' | 'Client Portal' | 'Contractor';
  size: string;
  uploadedAt: string;
}

const INITIAL_DOCS: FMDocument[] = [
  {
    id: 'doc-1',
    title: 'AFSS Annual Fire Safety Statement 2026.pdf',
    category: 'Compliance Certificate',
    property: 'The Pacific Heights Complex',
    visibility: 'Client Portal',
    size: '2.4 MB',
    uploadedAt: '2026-11-18',
  },
  {
    id: 'doc-2',
    title: 'Carrier Chiller 30XA O&M Manual.pdf',
    category: 'O&M Manual',
    property: 'The Pacific Heights Complex',
    visibility: 'Contractor',
    size: '8.1 MB',
    uploadedAt: '2026-10-04',
  },
  {
    id: 'doc-3',
    title: 'Lift Car #2 Statutory Inspection Log.pdf',
    category: 'Inspection Report',
    property: 'Harbour Tower Precinct',
    visibility: 'Staff Only',
    size: '1.7 MB',
    uploadedAt: '2026-11-22',
  },
  {
    id: 'doc-4',
    title: 'Main Switchboard Thermal Imaging Report.pdf',
    category: 'Inspection Report',
    property: 'Harbour Tower Precinct',
    visibility: 'Client Portal',
    size: '3.2 MB',
    uploadedAt: '2026-11-12',
  },
];

export const DocumentsLibrary: React.FC = () => {
  const [docs, setDocs] = useState<FMDocument[]>(INITIAL_DOCS);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('list');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [search, setSearch] = useState('');
  const [showUpload, setShowUpload] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<FMDocument | null>(null);

  const categories = ['All', 'O&M Manual', 'Compliance Certificate', 'Warranty', 'Inspection Report'];

  const filtered = docs.filter((d) => {
    const matchCat = categoryFilter === 'All' || d.category === categoryFilter;
    const matchSearch =
      !search.trim() ||
      d.title.toLowerCase().includes(search.toLowerCase()) ||
      d.property.toLowerCase().includes(search.toLowerCase());
    return matchCat && matchSearch;
  });

  return (
    <div className="bg-white rounded-xl border border-[#E5EEF5] p-5 sm:p-6 shadow-[0_1px_3px_rgba(8,41,74,0.03)] space-y-4 font-sans">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-[#F0F5FA]">
        <div>
          <h1 className="text-lg sm:text-xl font-bold tracking-tight text-[#102747]">Documents Library</h1>
          <p className="text-xs text-[#71849A] mt-0.5 font-medium">
            Centralised O&M manuals, statutory certificates, warranties, and inspection reports
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-[#E5EEF5] p-0.5 bg-[#F4F8FC]">
            <button
              onClick={() => setViewMode('list')}
              aria-label="List view"
              className={cn(
                'p-1.5 rounded-md transition cursor-pointer',
                viewMode === 'list' ? 'bg-white text-[#008F87] shadow-2xs' : 'text-[#71849A]'
              )}
            >
              <List className="w-4 h-4" />
            </button>
            <button
              onClick={() => setViewMode('grid')}
              aria-label="Grid view"
              className={cn(
                'p-1.5 rounded-md transition cursor-pointer',
                viewMode === 'grid' ? 'bg-white text-[#008F87] shadow-2xs' : 'text-[#71849A]'
              )}
            >
              <Grid className="w-4 h-4" />
            </button>
          </div>
          <button
            onClick={() => setShowUpload(!showUpload)}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#00B5A4] hover:bg-[#008F87] text-white rounded-lg text-xs font-bold shadow-2xs transition cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            <span>Upload Document</span>
          </button>
        </div>
      </div>

      {showUpload && (
        <div className="p-4 rounded-xl bg-[#F9FBFD] border border-[#D5E5F2]">
          <DocumentUploader
            onUploadComplete={(file) => {
              setDocs((prev) => [
                {
                  id: `doc-${Date.now()}`,
                  title: file.name,
                  category: 'Compliance Certificate',
                  property: 'The Pacific Heights Complex',
                  visibility: 'Staff Only',
                  size: `${Math.max(0.1, file.size / (1024 * 1024)).toFixed(1)} MB`,
                  uploadedAt: new Date().toISOString().slice(0, 10),
                },
                ...prev,
              ]);
              setShowUpload(false);
            }}
          />
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {categories.map((cat) => (
            <button
              key={cat}
              onClick={() => setCategoryFilter(cat)}
              className={cn(
                'px-3 py-1 rounded-full text-xs font-bold transition cursor-pointer border',
                categoryFilter === cat
                  ? 'bg-[#E6F8F6] text-[#008F87] border-[#00B5A4]'
                  : 'bg-transparent border-transparent text-[#4A6585] hover:bg-[#F4F8FC]'
              )}
            >
              {cat}
            </button>
          ))}
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-[#71849A] absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search documents..."
            className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg border border-[#D5E5F2]"
          />
        </div>
      </div>

      {viewMode === 'grid' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((doc) => (
            <div
              key={doc.id}
              onClick={() => setPreviewDoc(doc)}
              className="p-4 rounded-xl border border-[#E5EEF5] hover:border-[#00B5A4] bg-white cursor-pointer transition space-y-3"
            >
              <div className="flex items-start justify-between">
                <div className="w-9 h-9 rounded-lg bg-[#E6F8F6] text-[#008F87] flex items-center justify-center">
                  <FileText className="w-4 h-4" />
                </div>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-[#334B68]">
                  {doc.visibility}
                </span>
              </div>
              <div>
                <h3 className="text-xs font-bold text-[#102747] line-clamp-1">{doc.title}</h3>
                <p className="text-[11px] text-[#71849A] mt-0.5">{doc.property}</p>
              </div>
              <div className="flex items-center justify-between text-[11px] text-[#71849A] pt-2 border-t border-[#F0F5FA]">
                <span>{doc.category}</span>
                <span>{doc.size}</span>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="divide-y divide-[#F0F5FA] border border-[#E5EEF5] rounded-xl overflow-hidden">
          {filtered.map((doc) => (
            <div
              key={doc.id}
              onClick={() => setPreviewDoc(doc)}
              className="flex items-center justify-between px-4 py-3 hover:bg-[#F9FBFD] cursor-pointer transition text-xs"
            >
              <div className="flex items-center gap-3 min-w-0">
                <FileText className="w-4 h-4 text-[#008F87] shrink-0" />
                <div className="min-w-0">
                  <div className="font-bold text-[#102747] truncate">{doc.title}</div>
                  <div className="text-[11px] text-[#71849A]">
                    {doc.property} • {doc.category} • {doc.uploadedAt}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-[#334B68]">
                  <Shield className="w-3 h-3" /> {doc.visibility}
                </span>
                <button
                  type="button"
                  aria-label="Preview document"
                  className="p-1.5 rounded-md text-[#1493B8] hover:bg-[#E6F8F6]"
                >
                  <Eye className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {previewDoc && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-[#E5EEF5] shadow-xl w-full max-w-lg p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between pb-2 border-b border-[#F0F5FA]">
              <h3 className="text-sm font-bold text-[#102747]">{previewDoc.title}</h3>
              <button onClick={() => setPreviewDoc(null)} className="text-[#71849A] hover:text-[#102747]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="h-48 rounded-lg bg-[#F4F8FC] border border-dashed border-[#D5E5F2] flex flex-col items-center justify-center text-[#71849A] space-y-2">
              <FileText className="w-10 h-10 text-[#008F87]" />
              <div className="font-bold text-[#102747]">{previewDoc.category}</div>
              <div>
                {previewDoc.property} • {previewDoc.size} • Uploaded {previewDoc.uploadedAt}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
