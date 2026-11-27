/**
 * Invoice Uploader Unit Tests (FX-12 Phase 3; SCR-303, VX-061).
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { InvoiceUploader, type InvoiceUploadResult } from './invoice-uploader';

afterEach(cleanup);

describe('InvoiceUploader Component', () => {
  const schemeId = '11111111-1111-1111-1111-111111111111';

  it('renders upload area with file input and drag instructions', () => {
    render(<InvoiceUploader schemeId={schemeId} />);

    expect(screen.getByRole('region', { name: /Drag and drop file upload area/i })).toBeTruthy();
    expect(screen.getByLabelText(/Upload PDF invoice/i)).toBeTruthy();
    expect(screen.getByText(/Click to browse/i)).toBeTruthy();
    expect(screen.getByText(/PDF documents only/i)).toBeTruthy();
  });

  it('rejects non-PDF files on selection', async () => {
    const onError = vi.fn();
    render(<InvoiceUploader schemeId={schemeId} onError={onError} />);

    const input = screen.getByLabelText(/Upload PDF invoice/i) as HTMLInputElement;
    const file = new File(['image bytes'], 'receipt.jpg', { type: 'image/jpeg' });

    fireEvent.change(input, { target: { files: [file] } });

    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeTruthy();
      expect(screen.getByText(/Only PDF documents \(\.pdf\) are supported/i)).toBeTruthy();
    });
    expect(onError).toHaveBeenCalledWith(expect.stringContaining('Only PDF documents'));
  });

  it('rejects 0-byte empty files', async () => {
    const onError = vi.fn();
    render(<InvoiceUploader schemeId={schemeId} onError={onError} />);

    const input = screen.getByLabelText(/Upload PDF invoice/i) as HTMLInputElement;
    const emptyFile = new File([], 'empty.pdf', { type: 'application/pdf' });

    fireEvent.change(input, { target: { files: [emptyFile] } });

    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeTruthy();
      expect(screen.getByText(/The selected file is empty/i)).toBeTruthy();
    });
    expect(onError).toHaveBeenCalledWith(expect.stringContaining('empty'));
  });

  it('rejects files exceeding max size limit', async () => {
    const onError = vi.fn();
    render(<InvoiceUploader schemeId={schemeId} onError={onError} maxBytes={1024} />);

    const input = screen.getByLabelText(/Upload PDF invoice/i) as HTMLInputElement;
    const largeContent = new Uint8Array(2048);
    const largeFile = new File([largeContent], 'large.pdf', { type: 'application/pdf' });

    fireEvent.change(input, { target: { files: [largeFile] } });

    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeTruthy();
      expect(screen.getByText(/exceeds the maximum allowed limit/i)).toBeTruthy();
    });
    expect(onError).toHaveBeenCalled();
  });

  it('uploads valid PDF successfully, showing progress and success state with invoice reference', async () => {
    const onSuccess = vi.fn();
    const mockUploadResult: InvoiceUploadResult = {
      invoiceId: 'inv-12345',
      documentId: 'doc-67890',
      extractionId: 'ext-54321',
      processingStatus: 'UPLOADED',
      metadata: {
        fileName: 'Invoice_ABC.pdf',
        sizeBytes: 1024,
        mime: 'application/pdf',
        sha256: 'abc123hash',
      },
    };

    const mockUpload = vi.fn().mockResolvedValue(mockUploadResult);

    render(
      <InvoiceUploader
        schemeId={schemeId}
        onUpload={mockUpload}
        onSuccess={onSuccess}
      />,
    );

    const input = screen.getByLabelText(/Upload PDF invoice/i) as HTMLInputElement;
    const validPdfFile = new File(['%PDF-1.4 sample pdf %%EOF'], 'Invoice_ABC.pdf', {
      type: 'application/pdf',
    });

    fireEvent.change(input, { target: { files: [validPdfFile] } });

    await waitFor(() => {
      expect(screen.getByText(/Invoice PDF uploaded successfully/i)).toBeTruthy();
      expect(screen.getByTestId('invoice-id').textContent).toBe('inv-12345');
      expect(screen.getByTestId('document-id').textContent).toBe('doc-67890');
      expect(screen.getByText('UPLOADED')).toBeTruthy();
    });

    expect(onSuccess).toHaveBeenCalledWith(mockUploadResult);
  });

  it('displays error alert when upload promise rejects and allows retry', async () => {
    const mockUpload = vi.fn().mockRejectedValue(new Error('Network connection error'));
    render(<InvoiceUploader schemeId={schemeId} onUpload={mockUpload} />);

    const input = screen.getByLabelText(/Upload PDF invoice/i) as HTMLInputElement;
    const validPdfFile = new File(['%PDF-1.4 sample pdf %%EOF'], 'Invoice_ABC.pdf', {
      type: 'application/pdf',
    });

    fireEvent.change(input, { target: { files: [validPdfFile] } });

    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeTruthy();
      expect(screen.getByText(/Network connection error/i)).toBeTruthy();
      expect(screen.getByRole('button', { name: /Try Again/i })).toBeTruthy();
    });

    // Clicking try again resets error
    fireEvent.click(screen.getByRole('button', { name: /Try Again/i }));
    await waitFor(() => {
      expect(screen.queryByRole('alert')).toBeNull();
      expect(screen.getByText(/Click to browse/i)).toBeTruthy();
    });
  });
});
