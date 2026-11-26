/**
 * Minimal pure-TypeScript PDF 1.4 generator for reports and levy notices (VX-070, VX-023).
 * Produces valid %PDF-1.4 documents with Helvetica text lines and exact xref offsets, requiring no browser binary.
 */
const escapePdfText = (s: string) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)').replace(/[^\x20-\x7e]/g, '?');

/**
 * `footer`, when given, is printed at the bottom of every page followed by "Page x of y"; otherwise the page number
 * follows the title at the top (levy notices).
 */
export function renderTextPdf(title: string, lines: readonly string[], opts: { footer?: string } = {}): Buffer {
  const pageLines = opts.footer ? 46 : 48;
  const pages: string[][] = [];
  for (let i = 0; i < Math.max(1, lines.length); i += pageLines) {
    pages.push(lines.slice(i, i + pageLines));
  }

  // Object numbering:
  // 1: Catalog, 2: Pages, 3: Font (Helvetica), then per page: (contentObj, pageObj)
  const objects: string[] = [];
  const pageIds: number[] = [];

  for (let p = 0; p < pages.length; p++) {
    const contentId = 4 + p * 2;
    const pageId = 5 + p * 2;
    pageIds.push(pageId);

    const chunk = pages[p]!;
    const streamLines = [
      'BT',
      '/F1 11 Tf',
      '40 760 Td',
      opts.footer ? `(${escapePdfText(title)}) Tj` : `(${escapePdfText(title)} - Page ${p + 1} of ${pages.length}) Tj`,
      '/F1 9 Tf',
      '0 -20 Td',
      ...chunk.flatMap((line) => [`(${escapePdfText(line)}) Tj`, '0 -14 Td']),
      'ET',
      ...(opts.footer ? ['BT', '/F1 8 Tf', '40 30 Td', `(${escapePdfText(`${opts.footer} - Page ${p + 1} of ${pages.length}`)}) Tj`, 'ET'] : []),
    ];
    const stream = streamLines.join('\n');
    objects.push(`${contentId} 0 obj\n<< /Length ${Buffer.byteLength(stream, 'utf8')} >>\nstream\n${stream}\nendstream\nendobj\n`);
    objects.push(`${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`);
  }

  const header = '%PDF-1.4\n';
  const obj1 = `1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`;
  const obj2 = `2 0 obj\n<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>\nendobj\n`;
  const obj3 = `3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n`;

  const allObjs = [obj1, obj2, obj3, ...objects];
  const offsets: number[] = [0];
  let cursor = Buffer.byteLength(header, 'utf8');
  for (const o of allObjs) {
    offsets.push(cursor);
    cursor += Buffer.byteLength(o, 'utf8');
  }

  const xrefStart = cursor;
  const xrefRows = ['0000000000 65535 f '];
  for (let i = 1; i < offsets.length; i++) {
    xrefRows.push(`${String(offsets[i]).padStart(10, '0')} 00000 n `);
  }
  const trailer = `xref\n0 ${offsets.length}\n${xrefRows.join('\n')}\ntrailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

  return Buffer.from(header + allObjs.join('') + trailer, 'utf8');
}
