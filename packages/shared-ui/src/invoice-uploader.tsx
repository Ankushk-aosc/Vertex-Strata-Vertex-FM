/**
 * Invoice PDF Uploader Component (FX-12 Phase 3; WF-25, SCR-303, VX-061).
 * Features:
 * - Drag-and-drop zone with visual feedback
 * - File selection with PDF filter
 * - File name, size validation and display
 * - Client-side validation: rejects non-PDF, 0-byte and >25MB files
 * - Simulated/live upload progress indicator
 * - Success state with uploaded invoice reference & processing status badge
 * - Accessible error handling
 */
import { type ChangeEvent, type DragEvent, useId, useRef, useState } from 'react';
import { StatusBadge } from './status';

export const MAX_INVOICE_PDF_BYTES = 26_214_400; // 25 MB

export function formatFileSize(bytes: number): string {
  if (bytes === 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      if (typeof result === 'string') {
        const base64 = result.includes(',') ? result.split(',')[1] : result;
        resolve(base64 ?? '');
      } else if (result instanceof ArrayBuffer) {
        const bytes = new Uint8Array(result);
        let binary = '';
        for (let i = 0; i < bytes.byteLength; i++) {
          binary += String.fromCharCode(bytes[i]!);
        }
        resolve(btoa(binary));
      } else {
        reject(new Error('Failed to read file as base64'));
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error('File read error'));
    reader.readAsDataURL(file);
  });
}

export interface InvoiceUploadResult {
  invoiceId: string;
  documentId: string;
  extractionId: string;
  processingStatus: 'UPLOADED';
  metadata: {
    fileName: string;
    sizeBytes: number;
    mime: string;
    sha256?: string;
    uploadedAt?: string;
  };
}

export interface InvoiceUploaderProps {
  schemeId?: string;
  onUpload?: (payload: { schemeId: string; fileName: string; fileBase64: string; mime: string }) => Promise<InvoiceUploadResult>;
  onSuccess?: (result: InvoiceUploadResult) => void;
  onError?: (error: string) => void;
  disabled?: boolean;
  maxBytes?: number;
  className?: string;
}

export function InvoiceUploader({
  schemeId,
  onUpload,
  onSuccess,
  onError,
  disabled = false,
  maxBytes = MAX_INVOICE_PDF_BYTES,
  className = '',
}: InvoiceUploaderProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadStatus, setUploadStatus] = useState<'idle' | 'uploading' | 'success' | 'error'>('idle');
  const [progress, setProgress] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [uploadResult, setUploadResult] = useState<InvoiceUploadResult | null>(null);

  const inputId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const validateFile = (file: File): string | null => {
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      return 'Only PDF documents (.pdf) are supported.';
    }
    if (file.size === 0) {
      return 'The selected file is empty (0 bytes).';
    }
    if (file.size > maxBytes) {
      return `File size (${formatFileSize(file.size)}) exceeds the maximum allowed limit of ${formatFileSize(maxBytes)}.`;
    }
    return null;
  };

  const processFile = async (file: File) => {
    const error = validateFile(file);
    if (error) {
      setErrorMessage(error);
      setUploadStatus('error');
      onError?.(error);
      return;
    }

    setErrorMessage(null);
    setSelectedFile(file);
    setUploadStatus('uploading');
    setProgress(15);

    try {
      const base64 = await fileToBase64(file);
      setProgress(50);

      let result: InvoiceUploadResult;
      if (onUpload) {
        result = await onUpload({
          schemeId: schemeId ?? '00000000-0000-0000-0000-000000000000',
          fileName: file.name,
          fileBase64: base64,
          mime: 'application/pdf',
        });
      } else {
        // Default direct POST to backend
        const response = await fetch('/api/v1/ai/extractions/upload', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            schemeId: schemeId ?? '00000000-0000-0000-0000-000000000000',
            fileName: file.name,
            fileBase64: base64,
            mime: 'application/pdf',
          }),
        });

        if (!response.ok) {
          const errData = await response.json().catch(() => ({}));
          throw new Error(errData.detail || errData.message || `Upload failed with status ${response.status}`);
        }

        result = (await response.json()) as InvoiceUploadResult;
      }

      setProgress(100);
      setUploadResult(result);
      setUploadStatus('success');
      onSuccess?.(result);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to upload invoice PDF';
      setErrorMessage(msg);
      setUploadStatus('error');
      onError?.(msg);
    }
  };

  const handleDragEnter = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!disabled && uploadStatus !== 'uploading') {
      setIsDragging(true);
    }
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);

    if (disabled || uploadStatus === 'uploading') return;

    const files = e.dataTransfer.files;
    if (files && files.length > 0) {
      const file = files[0];
      if (file) void processFile(file);
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      const file = files[0];
      if (file) void processFile(file);
    }
  };

  const handleReset = () => {
    setSelectedFile(null);
    setUploadResult(null);
    setUploadStatus('idle');
    setProgress(0);
    setErrorMessage(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  return (
    <div className={`vx-invoice-uploader space-y-4 ${className}`} aria-label="Invoice PDF Uploader">
      {/* Upload Zone */}
      {uploadStatus !== 'success' && (
        <div
          role="region"
          aria-label="Drag and drop file upload area"
          onDragEnter={handleDragEnter}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          onClick={() => !disabled && uploadStatus !== 'uploading' && fileInputRef.current?.click()}
          className={`relative flex flex-col items-center justify-center rounded-lg border-2 border-dashed p-8 text-center transition-colors cursor-pointer ${
            disabled
              ? 'cursor-not-allowed border-slate-200 bg-slate-50 text-slate-400'
              : isDragging
                ? 'border-blue-500 bg-blue-50/70 text-blue-900'
                : 'border-slate-300 bg-white hover:border-slate-400 text-slate-600'
          }`}
        >
          <input
            ref={fileInputRef}
            id={inputId}
            type="file"
            accept=".pdf,application/pdf"
            className="sr-only"
            disabled={disabled || uploadStatus === 'uploading'}
            onChange={handleFileChange}
            aria-label="Upload PDF invoice"
          />

          <svg
            className={`h-12 w-12 ${isDragging ? 'text-blue-600' : 'text-slate-400'}`}
            stroke="currentColor"
            fill="none"
            viewBox="0 0 48 48"
            aria-hidden="true"
          >
            <path
              d="M28 8H12a4 4 0 00-4 4v24a4 4 0 004 4h24a4 4 0 004-4V20L28 8z"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path d="M28 8v12h12" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M24 34v-8m-4 4l4-4 4 4" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>

          <p className="mt-3 text-sm font-medium text-slate-900">
            <span className="text-blue-600 hover:text-blue-500">Click to browse</span> or drag and drop invoice PDF
          </p>
          <p className="mt-1 text-xs text-slate-500">
            PDF documents only (up to {formatFileSize(maxBytes)})
          </p>
        </div>
      )}

      {/* Selected File & Progress State */}
      {uploadStatus === 'uploading' && selectedFile && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-4" aria-live="polite">
          <div className="flex items-center justify-between text-sm">
            <div className="flex items-center gap-2 truncate">
              <span className="font-semibold text-slate-700">Uploading:</span>
              <span className="truncate text-slate-900">{selectedFile.name}</span>
              <span className="text-xs text-slate-500">({formatFileSize(selectedFile.size)})</span>
            </div>
            <span className="font-medium text-blue-600">{progress}%</span>
          </div>
          <div
            role="progressbar"
            aria-label="Upload progress"
            aria-valuenow={progress}
            aria-valuemin={0}
            aria-valuemax={100}
            className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-200"
          >
            <div
              className="h-full rounded-full bg-blue-600 transition-all duration-300 ease-out"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      )}

      {/* Success Notification */}
      {uploadStatus === 'success' && uploadResult && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-lg border border-green-200 bg-green-50/70 p-5 text-green-900"
        >
          <div className="flex items-start gap-3">
            <div className="rounded-full bg-green-100 p-1 text-green-600">
              <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <div className="flex-1 space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="font-semibold text-green-950">Invoice PDF uploaded successfully</h4>
                <StatusBadge status={uploadResult.processingStatus} />
              </div>
              <p className="text-sm text-green-800">
                The document has been securely stored, validated, and linked to invoice records.
              </p>

              {/* Uploaded Reference Card */}
              <div className="mt-3 rounded border border-green-200 bg-white/90 p-3 text-xs text-slate-700 shadow-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <span className="text-slate-500 font-medium">Invoice Reference:</span>{' '}
                    <span className="font-mono text-slate-900 select-all" data-testid="invoice-id">
                      {uploadResult.invoiceId}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 font-medium">Document ID:</span>{' '}
                    <span className="font-mono text-slate-900 select-all" data-testid="document-id">
                      {uploadResult.documentId}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 font-medium">File Name:</span>{' '}
                    <span className="text-slate-900">{uploadResult.metadata.fileName}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 font-medium">File Size:</span>{' '}
                    <span className="text-slate-900">{formatFileSize(uploadResult.metadata.sizeBytes)}</span>
                  </div>
                </div>
              </div>

              <div className="mt-4 flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={handleReset}
                  className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 shadow-xs"
                >
                  Upload Another Invoice
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Error Alert */}
      {uploadStatus === 'error' && errorMessage && (
        <div
          role="alert"
          aria-live="assertive"
          className="rounded-lg border border-red-200 bg-red-50 p-4 text-red-900"
        >
          <div className="flex items-start gap-3">
            <svg
              className="h-5 w-5 text-red-500 mt-0.5 shrink-0"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
              />
            </svg>
            <div className="flex-1">
              <h5 className="font-semibold">Upload failed</h5>
              <p className="mt-1 text-sm text-red-800">{errorMessage}</p>
              <button
                type="button"
                onClick={handleReset}
                className="mt-3 rounded border border-red-300 bg-white px-3 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
              >
                Try Again
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
