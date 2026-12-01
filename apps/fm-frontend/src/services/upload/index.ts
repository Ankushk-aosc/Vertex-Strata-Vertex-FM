/**
 * Cloud Storage / Document Upload Service (S3 / Azure Blob / MinIO)
 */
export interface UploadOptions {
  category?: 'invoice' | 'photo' | 'compliance' | 'manual';
  onProgress?: (percent: number) => void;
}

export async function uploadDocument(file: File, _options?: UploadOptions): Promise<{ url: string; fileId: string }> {
  // Simulates cloud presigned URL upload pipeline with instant mock fallback
  return new Promise((resolve) => {
    setTimeout(() => {
      resolve({
        url: URL.createObjectURL(file),
        fileId: `doc_${Date.now()}_${file.name}`,
      });
    }, 600);
  });
}
