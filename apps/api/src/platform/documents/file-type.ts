/**
 * Upload type check (docs/04-shared-platform/COMMON_SERVICES.md "magic-number type check (allow-list …)";
 * SECURITY_ARCHITECTURE.md "Malware, polyglots"; SEC-11). The declared mime must match the file's own signature,
 * and content that makes a file dangerous as another format (PDF JavaScript, embedded HTML/script, Office macros)
 * is rejected. heic→jpg conversion is not in the OPENAPI mime enum and is not implemented (flagged).
 */
export const ALLOWED_MIME = [
  'application/pdf',
  'image/png',
  'image/jpeg',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/csv',
] as const;
export type AllowedMime = (typeof ALLOWED_MIME)[number];

export const MAX_UPLOAD_BYTES = 26_214_400; // 25 MB (COMMON_SERVICES.md; documents.size_bytes CHECK)

export type TypeCheck = { ok: true } | { ok: false; reason: string };

const startsWith = (buf: Buffer, sig: number[]) => sig.every((b, i) => buf[i] === b);
const has = (buf: Buffer, text: string) => buf.includes(Buffer.from(text, 'latin1'));

/** Markers of active content that turn a document into a script carrier. */
const ACTIVE_CONTENT = ['<script', '<html', '<svg', 'javascript:'];

function detect(buf: Buffer): AllowedMime | 'zip' | null {
  if (startsWith(buf, [0x25, 0x50, 0x44, 0x46, 0x2d])) return 'application/pdf'; // %PDF-
  if (startsWith(buf, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (startsWith(buf, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (startsWith(buf, [0x50, 0x4b, 0x03, 0x04])) return 'zip';
  return null;
}

function isPlainText(buf: Buffer): boolean {
  for (const b of buf) if (b === 0 || (b < 0x20 && b !== 0x09 && b !== 0x0a && b !== 0x0d)) return false;
  return Buffer.from(buf.toString('utf8'), 'utf8').equals(buf); // valid UTF-8 round-trip
}

export function checkFileType(buf: Buffer, declared: string): TypeCheck {
  if (!(ALLOWED_MIME as readonly string[]).includes(declared)) return { ok: false, reason: `type ${declared} is not allowed` };
  if (buf.length === 0) return { ok: false, reason: 'the file is empty' };
  if (buf.length > MAX_UPLOAD_BYTES) return { ok: false, reason: 'the file is larger than 25 MB' };
  const lower = buf.toString('latin1').toLowerCase();
  const detected = detect(buf);

  switch (declared as AllowedMime) {
    case 'application/pdf':
      if (detected !== 'application/pdf') return { ok: false, reason: 'the content is not a PDF' };
      if (/\/(javascript|js|launch|embeddedfile|openaction\s*<<[^>]*\/s\s*\/javascript)\b/i.test(lower) || ACTIVE_CONTENT.some((m) => lower.includes(m))) {
        return { ok: false, reason: 'the PDF contains active content (JavaScript, launch actions or embedded files)' };
      }
      return { ok: true };
    case 'image/png':
    case 'image/jpeg':
      if (detected !== declared) return { ok: false, reason: `the content is not ${declared}` };
      if (ACTIVE_CONTENT.some((m) => lower.includes(m)) || has(buf, '%PDF-')) return { ok: false, reason: 'the image also contains another format (polyglot)' };
      return { ok: true };
    case 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
    case 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': {
      if (detected !== 'zip' || !has(buf, '[Content_Types].xml')) return { ok: false, reason: 'the content is not an Office Open XML document' };
      const part = declared.endsWith('document') ? 'word/' : 'xl/';
      if (!has(buf, part)) return { ok: false, reason: `the package has no ${part} part` };
      if (has(buf, 'vbaProject.bin') || has(buf, 'activeX')) return { ok: false, reason: 'macro-enabled or ActiveX content is not allowed' };
      return { ok: true };
    }
    case 'text/csv':
      if (detected !== null || !isPlainText(buf)) return { ok: false, reason: 'the content is not plain UTF-8 text' };
      if (ACTIVE_CONTENT.some((m) => lower.includes(m))) return { ok: false, reason: 'the CSV contains markup or script' };
      return { ok: true };
  }
}

/** Images show inline; everything else downloads as an attachment (COMMON_SERVICES.md). */
export const isInlineImage = (mime: string) => mime === 'image/png' || mime === 'image/jpeg';
