import { z } from 'zod';
import { luhnValid } from '@vertex/domain-kit';

export const aiDraftReplySchema = z.object({
  sourceEmail: z.object({
    from: z.string().email().max(254),
    subject: z.string().trim().max(998).optional(),
    body: z.string().max(20_000),
  }).strict(),
}).strict();

export function sanitizeDraftReply(value: string) {
  const draft = value.trim();
  const sensitive = /\b(?:tfn|tax file number)\s*[:#-]?\s*\d(?:[ -]?\d){7,8}\b/i.test(draft)
    || /\bbsb\s*[:#-]?\s*\d{3}[ -]?\d{3}\b.{0,40}\b(?:account|acct)\s*(?:number|no\.?|#)?\s*[:#-]?\s*\d/i.test(draft)
    || [...draft.matchAll(/\b\d(?:[ -]?\d){12,18}\b/g)].some(([number]) => luhnValid(number.replace(/[ -]/g, '')));
  if (!draft || draft.length > 20_000 || /[<>]|!\[|https?:\/\//i.test(draft) || sensitive) {
    throw new Error('Draft reply failed output validation');
  }
  return draft;
}
