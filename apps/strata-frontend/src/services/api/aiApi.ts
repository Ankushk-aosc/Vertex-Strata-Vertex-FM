import { ApiProblemError, apiSend } from './vertexApi';

/**
 * AI assistant (apps/api/src/ai/ai.controller.ts; ai.assistant.use): POST /ai/conversations then
 * POST /ai/conversations/{id}/messages. The reply is the configured model's own answer; when no provider answers the
 * API returns 503 AI_UNAVAILABLE and nothing is invented here.
 */

/** The API's limit on one message (messageSchema: 1..4000 characters). */
export const MAX_MESSAGE_CHARS = 4000;

export interface AiReply {
  message: { id: string; role: 'assistant'; content: string };
  provider: string;
  model: string;
  fallbackUsed: boolean;
}

export function createConversation(context?: Record<string, unknown>): Promise<{ id: string }> {
  return apiSend<{ id: string }>('POST', '/ai/conversations', context ? { product: 'strata', context } : { product: 'strata' });
}

export function sendMessage(conversationId: string, content: string): Promise<AiReply> {
  return apiSend<AiReply>('POST', `/ai/conversations/${encodeURIComponent(conversationId)}/messages`, { content });
}

const INSTRUCTIONS = [
  'You are helping a strata manager reply to a message from an owner or resident.',
  'Write a polite, concise reply in plain text that the manager can edit and send.',
  'Do not invent by-law numbers, legislation, amounts, dates or commitments that are not in the message;',
  'where a fact is needed that you do not have, leave a placeholder in square brackets for the manager to fill in.',
  'Reply with the draft only, no preamble.',
].join(' ');

/** The prompt sent to the model; the inbound message is cut so the whole prompt stays within the API limit. */
export function draftPrompt(inbound: string, notes?: string): string {
  const extra = notes?.trim() ? `\n\nManager's notes for the reply:\n${notes.trim()}` : '';
  const head = `${INSTRUCTIONS}${extra}\n\nInbound message:\n"""\n`;
  const tail = '\n"""';
  const room = MAX_MESSAGE_CHARS - head.length - tail.length;
  return `${head}${inbound.trim().slice(0, Math.max(0, room))}${tail}`;
}

/** Room left for the inbound message once the instructions and notes are counted. */
export function inboundRoom(notes?: string): number {
  return MAX_MESSAGE_CHARS - draftPrompt('', notes).length;
}

/** Start a conversation and ask for a draft reply; the answer is the model's text. */
export async function draftReply(inbound: string, notes?: string): Promise<AiReply> {
  const conv = await createConversation({ purpose: 'draft_reply' });
  return sendMessage(conv.id, draftPrompt(inbound, notes));
}

export function isAiUnavailable(e: unknown): boolean {
  return e instanceof ApiProblemError && (e.body.code === 'AI_UNAVAILABLE' || e.status === 503);
}
