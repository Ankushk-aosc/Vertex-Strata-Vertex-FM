/**
 * Test PDF generator for Scanned, Mixed, Poor-Quality, and Corrupted PDFs (FX-12 Phase 4).
 */

export interface ScannedPageSpec {
  type: 'text' | 'scanned';
  text?: string;
  isPoorQuality?: boolean;
  simulateOcrFailure?: boolean;
}

/**
 * Creates valid PDF buffers with specified page types (text or scanned image).
 */
export function createMultiTypePdf(pages: ScannedPageSpec[]): Buffer {
  const objects: string[] = [];
  const kids: string[] = [];

  // Catalog is obj 1
  // Pages is obj 2
  // Font is obj 3
  objects.push('<< /Type /Catalog /Pages 2 0 R >>'); // obj 1
  objects.push('PAGES_PLACEHOLDER'); // obj 2 (will replace with count & kids)
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'); // obj 3

  let nextObjId = 4;

  for (let i = 0; i < pages.length; i++) {
    const page = pages[i]!;
    const pageObjId = nextObjId++;
    kids.push(`${pageObjId} 0 R`);

    if (page.type === 'text') {
      const text = page.text || 'Standard digital invoice text';
      const escaped = text.replace(/[\\()]/g, '\\$&');
      const stream = `BT /F1 10 Tf 40 740 Td (${escaped}) Tj ET`;
      const contentObjId = nextObjId++;

      objects.push(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentObjId} 0 R >>`,
      );
      objects.push(`<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`);
    } else {
      // Scanned page: Image XObject, NO text stream
      const imageObjId = nextObjId++;
      const contentObjId = nextObjId++;

      let payload = `SCAN_TEXT_START\n${page.text || 'Scanned invoice text'}\nSCAN_TEXT_END`;
      if (page.isPoorQuality) {
        payload += '\nPOOR_QUALITY_SCAN\n/PoorQuality true';
      }
      if (page.simulateOcrFailure) {
        payload += '\nSIMULATE_OCR_FAILURE';
      }

      const drawStream = `q 612 0 0 792 0 0 cm /Im1 Do Q`;

      objects.push(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /XObject << /Im1 ${imageObjId} 0 R >> >> /Contents ${contentObjId} 0 R >>`,
      );
      objects.push(
        `<< /Type /XObject /Subtype /Image /Width ${page.isPoorQuality ? 300 : 1200} /Height ${
          page.isPoorQuality ? 300 : 1600
        } /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode ${
          page.isPoorQuality ? '/PoorQuality true ' : ''
        }/Length ${Buffer.byteLength(payload)} >>\nstream\n${payload}\nendstream`,
      );
      objects.push(`<< /Length ${Buffer.byteLength(drawStream)} >>\nstream\n${drawStream}\nendstream`);
    }
  }

  // Update Pages object (obj 2)
  objects[1] = `<< /Type /Pages /Count ${pages.length} /Kids [${kids.join(' ')}] >>`;

  let pdf = '%PDF-1.4\n';
  const xref: string[] = [];

  for (let i = 0; i < objects.length; i++) {
    const offset = Buffer.byteLength(pdf);
    pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
    xref.push(`${String(offset).padStart(10, '0')} 00000 n \n`);
  }

  const startXref = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${xref.join('')}`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${startXref}\n%%EOF\n`;

  return Buffer.from(pdf, 'latin1');
}

/** Creates an empty 1-page PDF with no text and no images. */
export function createEmptyPdf(): Buffer {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>', // 1
    '<< /Type /Pages /Count 1 /Kids [3 0 R] >>', // 2
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R >>', // 3
    '<< /Length 0 >>\nstream\n\nendstream', // 4
  ];

  let pdf = '%PDF-1.4\n';
  const xref: string[] = [];

  for (let i = 0; i < objects.length; i++) {
    const offset = Buffer.byteLength(pdf);
    pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
    xref.push(`${String(offset).padStart(10, '0')} 00000 n \n`);
  }

  const startXref = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${xref.join('')}`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${startXref}\n%%EOF\n`;

  return Buffer.from(pdf, 'latin1');
}
