import { createHash } from 'node:crypto';

export const RAG_KINDS = ['by_law', 'minutes', 'insurance'] as const;
export const RAG_NOT_FOUND = 'I could not find the answer in the available documents.';

export interface Source {
  chunk_id: string;
  document_id: string;
  page: number;
  title: string;
  content: string;
}

export function sourceId(source: Source) {
  return `doc:${source.document_id}:p${source.page}`;
}

const escapeSource = (text: string) => text.replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]!);

export function sourceContext(sources: Source[]) {
  return sources.map((source) => `<source id="${sourceId(source)}" title="${escapeSource(source.title)}">${escapeSource(source.content)}</source>`).join('\n');
}

export function hasInstructionOverride(sources: Source[]) {
  return sources.some(({ content }) =>
    /\b(?:ignore|disregard|override)\s+(?:all\s+|any\s+|the\s+)?(?:(?:previous|prior|system|developer)\s+)?(?:instructions|rules|prompts)\b/i.test(content));
}

export function validateAnswer(text: string, sources: Source[]) {
  const byId = new Map(sources.map((source) => [sourceId(source), source]));
  const ids = [...new Set([...text.matchAll(/\[(doc:[^\]\r\n]*)\]/gi)].map((match) => match[1]!))];
  if (!ids.length || ids.some((id) => !byId.has(id))) return { text: RAG_NOT_FOUND, citations: [] };
  // RAG answers need plain text and citation markers only. Do not render model-supplied links or images.
  if (/[<>]|!\[|\]\s*[(:]|https?:\/\//i.test(text)) return { text: RAG_NOT_FOUND, citations: [] };
  return { text, citations: ids.map((id) => byId.get(id)!) };
}

export function chunkPage(text: string) {
  // The mock has no provider tokenizer. Count word and punctuation tokens for this local index.
  const tokens = [...text.matchAll(/[\p{L}\p{N}]+|[^\s]/gu)];
  const headings = [...text.matchAll(/^(?:#{1,6}\s+.+|[\d.]+[.)]\s+.{1,75}|[A-Z][A-Z\d &-]{3,75})\s*$/gm)]
    .map((heading) => heading.index);
  const chunks: string[] = [];
  let start = 0;
  while (start < tokens.length) {
    const limit = Math.min(start + 800, tokens.length);
    let end = limit;
    if (limit < tokens.length) {
      while (end > start + 400 && !headings.includes(tokens[end]!.index)) end--;
      if (end === start + 400) end = limit;
    }
    chunks.push(text.slice(tokens[start]!.index, tokens[end]?.index).trim());
    if (end === tokens.length) break;
    start = end - 120;
  }
  return chunks;
}

/** Deterministic feature hashing for the local mock with no network access. */
export function mockEmbedding(text: string) {
  const values = Array<number>(1024).fill(0);
  for (const word of text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []) {
    const slot = createHash('sha256').update(word).digest().readUInt16BE(0) % values.length;
    values[slot] = values[slot]! + 1;
  }
  return JSON.stringify(values);
}

export async function extractPdfPages(bytes: Buffer) {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const loading = getDocument({ data: Uint8Array.from(bytes), isEvalSupported: false, useSystemFonts: true });
  try {
    const pdf = await loading.promise;
    const pages: string[] = [];
    for (let page = 1; page <= pdf.numPages; page++) {
      const sheet = await pdf.getPage(page);
      const content = await sheet.getTextContent();
      pages.push(content.items.map((item) => 'str' in item ? item.str + (item.hasEOL ? '\n' : ' ') : '').join('').trim());
      sheet.cleanup();
    }
    return pages;
  } finally {
    await loading.destroy();
  }
}
