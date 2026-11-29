import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { AppError, type Problem, problemTitle, problemType } from './errors';

/**
 * Turns every error into application/problem+json (RFC 9457) with `code` and `traceId`.
 * Internals (stack traces, SQL, driver messages) never reach the client; 5xx are logged server-side.
 */

const STATUS_CODES: Record<number, string> = {
  400: 'MALFORMED_REQUEST',
  401: 'UNAUTHENTICATED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  405: 'METHOD_NOT_ALLOWED',
  406: 'MALFORMED_REQUEST',
  409: 'CONFLICT',
  413: 'PAYLOAD_TOO_LARGE',
  415: 'UNSUPPORTED_MEDIA_TYPE',
  422: 'VALIDATION_FAILED',
  429: 'RATE_LIMITED',
};

/** Normalises anything thrown into an AppError. Exported for unit tests. */
export function toAppError(err: unknown): AppError {
  if (err instanceof AppError) return err;

  if (err instanceof HttpException) {
    const status = err.getStatus();
    if (status >= 500) return new AppError(500, 'INTERNAL', { detail: 'An unexpected error occurred' });
    return new AppError(status, STATUS_CODES[status] ?? 'MALFORMED_REQUEST', { detail: httpDetail(err) });
  }

  const e = err as { statusCode?: number; code?: string; message?: string; severity?: string };

  // Database rule violations raised by the ledger triggers (migration 0001).
  if (typeof e.severity === 'string' && typeof e.message === 'string') {
    if (e.message.startsWith('UNBALANCED_ENTRY')) {
      return new AppError(422, 'UNBALANCED_ENTRY', { detail: 'Debits and credits of the journal entry must be equal' });
    }
    if (e.message.startsWith('PERIOD_CLOSED')) {
      return new AppError(409, 'PERIOD_CLOSED', { detail: 'The accounting period is closed' });
    }
    // Text the database cannot store (a NUL byte that bypassed the pipe, e.g. in a query string): a client error.
    if (e.code === '22P05' || e.code === '22021') {
      return new AppError(422, 'VALIDATION_FAILED', { detail: 'The request contains a character that cannot be stored' });
    }
  }

  // Fastify request errors (bad JSON, body too large, unsupported media type): client errors with safe messages.
  if (typeof e.statusCode === 'number' && e.statusCode >= 400 && e.statusCode < 500 && e.code?.startsWith('FST_')) {
    const detail =
      e.statusCode === 413 ? 'The request body is larger than 1 MB' : e.statusCode === 415 ? 'The request body must be JSON (Content-Type: application/json)' : 'The request body could not be parsed';
    return new AppError(e.statusCode, STATUS_CODES[e.statusCode] ?? 'MALFORMED_REQUEST', { detail });
  }
  if (err instanceof SyntaxError && e.statusCode === 400) {
    return new AppError(400, 'MALFORMED_REQUEST', { detail: 'The request body is not valid JSON' });
  }

  return new AppError(500, 'INTERNAL', { detail: 'An unexpected error occurred' });
}

function httpDetail(err: HttpException): string {
  const response = err.getResponse();
  if (typeof response === 'string') return response;
  const message = (response as { message?: unknown }).message;
  if (Array.isArray(message)) return message.join('; ');
  return typeof message === 'string' ? message : err.message;
}

export function toProblem(error: AppError, req: FastifyRequest): Problem {
  const problem: Problem = {
    type: problemType(error.code),
    title: problemTitle(error.code, error.status),
    status: error.status,
    code: error.code,
    detail: error.detail,
    instance: req.url.split('?')[0],
    traceId: req.traceId,
    ...error.extensions,
  };
  if (error.errors?.length) problem.errors = error.errors;
  return problem;
}

@Catch()
export class ProblemFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const req = host.switchToHttp().getRequest<FastifyRequest>();
    const reply = host.switchToHttp().getResponse<FastifyReply>();
    const error = toAppError(exception);

    if (error.status >= 500) req.log.error({ err: exception, code: error.code }, 'request failed');
    else req.log.debug({ code: error.code, status: error.status }, 'request rejected');

    if (error.retryAfter !== undefined) reply.header('Retry-After', String(error.retryAfter));
    for (const [name, value] of Object.entries(error.headers ?? {})) reply.header(name, value);
    reply
      .status(error.status)
      .header('Content-Type', 'application/problem+json; charset=utf-8')
      .send(JSON.stringify(toProblem(error, req)));
  }
}
