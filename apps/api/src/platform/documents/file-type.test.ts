/** SEC-11 unit level: magic-byte allow-list, mime spoofing and polyglots. */
import { describe, expect, it } from 'vitest';
import { checkFileType } from './file-type';

const pdf = Buffer.from('%PDF-1.7\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF');
const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('IHDR....IEND')]);
const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from('JFIF....')]);
const docx = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from('....[Content_Types].xml....word/document.xml....')]);
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

describe('checkFileType', () => {
  it('accepts genuine files of every allowed type', () => {
    expect(checkFileType(pdf, 'application/pdf')).toEqual({ ok: true });
    expect(checkFileType(png, 'image/png')).toEqual({ ok: true });
    expect(checkFileType(jpg, 'image/jpeg')).toEqual({ ok: true });
    expect(checkFileType(docx, DOCX)).toEqual({ ok: true });
    expect(checkFileType(Buffer.from([0x50, 0x4b, 0x03, 0x04, ...Buffer.from('[Content_Types].xml xl/workbook.xml')]), XLSX)).toEqual({ ok: true });
    expect(checkFileType(Buffer.from('lot,amount\n1,100.00\n'), 'text/csv')).toEqual({ ok: true });
  });

  it('rejects a mime spoof: content does not match the declared type', () => {
    expect(checkFileType(Buffer.from('MZ\x90\x00 not a pdf'), 'application/pdf').ok).toBe(false); // an .exe called .pdf
    expect(checkFileType(pdf, 'image/png').ok).toBe(false);
    expect(checkFileType(png, 'text/csv').ok).toBe(false);
    expect(checkFileType(docx, XLSX).ok).toBe(false);
  });

  it('rejects polyglots and active content (SEC-11: PDF header + JS)', () => {
    expect(checkFileType(Buffer.from('%PDF-1.4\n1 0 obj << /OpenAction << /S /JavaScript /JS (app.alert(1)) >> >> endobj'), 'application/pdf').ok).toBe(false);
    expect(checkFileType(Buffer.from('%PDF-1.4\n<script>alert(1)</script>'), 'application/pdf').ok).toBe(false);
    expect(checkFileType(Buffer.concat([png, Buffer.from('<html><script>x()</script>')]), 'image/png').ok).toBe(false);
    expect(checkFileType(Buffer.concat([jpg, Buffer.from('%PDF-1.4 hidden pdf')]), 'image/jpeg').ok).toBe(false);
    expect(checkFileType(Buffer.concat([docx, Buffer.from('word/vbaProject.bin')]), DOCX).ok).toBe(false);
    expect(checkFileType(Buffer.from('a,b\n=cmd|<script>\n'), 'text/csv').ok).toBe(false);
  });

  it('rejects disallowed types, empty files and binary CSV', () => {
    expect(checkFileType(Buffer.from('GIF89a'), 'image/gif').ok).toBe(false);
    expect(checkFileType(Buffer.alloc(0), 'application/pdf').ok).toBe(false);
    expect(checkFileType(Buffer.from([0x61, 0x00, 0x62]), 'text/csv').ok).toBe(false);
  });
});
