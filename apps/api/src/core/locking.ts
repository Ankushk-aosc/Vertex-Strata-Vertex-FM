import type { FastifyReply } from 'fastify';
import { Errors } from './errors';

/**
 * Optimistic locking (docs/07-api/ERROR_MODEL.md): GET returns `ETag: "<version>"`, PATCH sends
 * `If-Match: "<version>"`, and a stale version gets 409 VERSION_CONFLICT (see ScopedRepository.updateVersioned).
 */

export function etag(version: number): string {
  return `"${version}"`;
}

export function setEtag(reply: FastifyReply, version: number): void {
  reply.header('ETag', etag(version));
}

/** Parses If-Match. It is required on versioned updates: without it a lost update cannot be detected. */
export function parseIfMatch(header: string | string[] | undefined): number {
  const value = (Array.isArray(header) ? header[0] : header)?.trim();
  const match = value ? /^(?:W\/)?"(\d{1,9})"$/.exec(value) : null;
  if (!match) {
    throw Errors.malformed('The If-Match header is required, with the version from the ETag (e.g. If-Match: "3")', [
      { path: '/headers/if-match', code: 'REQUIRED', message: 'must be a quoted version number' },
    ]);
  }
  return Number(match[1]);
}
