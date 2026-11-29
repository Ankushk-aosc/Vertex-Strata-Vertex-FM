/**
 * Error model (docs/07-api/ERROR_MODEL.md): every error leaves the API as RFC 9457 Problem Details.
 * Throw AppError from services; the ProblemFilter turns it (and anything else) into application/problem+json.
 */

export const ERROR_BASE_URI = 'https://errors.vertex.local/';

/** Codes from ERROR_MODEL.md plus the pagination/filtering/idempotency codes defined in their own docs. */
export const ERROR_TITLES = {
  MALFORMED_REQUEST: 'Malformed request',
  METHOD_NOT_ALLOWED: 'Method not allowed',
  UNSUPPORTED_MEDIA_TYPE: 'Unsupported media type',
  INVALID_CURSOR: 'Invalid cursor',
  UNKNOWN_FILTER: 'Unknown filter',
  UNAUTHENTICATED: 'Authentication required',
  FORBIDDEN: 'Forbidden',
  /** FT-SH-01: the tenant does not license the product whose route was called. */
  PRODUCT_NOT_LICENSED: 'Product not licensed',
  /** P0-05: a staff account called without MFA evidence in its token. */
  MFA_REQUIRED: 'Two-step verification required',
  /** P0-05: a sensitive action needs MFA within the last 15 minutes. */
  STEP_UP_MFA_REQUIRED: 'Recent two-step verification required',
  NOT_FOUND: 'Not found',
  VERSION_CONFLICT: 'Version conflict',
  IDEMPOTENCY_KEY_REUSED: 'Idempotency key reused',
  REQUEST_IN_PROGRESS: 'Request in progress',
  PERIOD_CLOSED: 'Period closed',
  PAYLOAD_TOO_LARGE: 'Payload too large',
  VALIDATION_FAILED: 'Validation failed',
  UNBALANCED_ENTRY: 'Unbalanced journal entry',
  RATE_LIMITED: 'Too many requests',
  INTERNAL: 'Internal error',
  DEPENDENCY_UNAVAILABLE: 'Dependency unavailable',
} as const;

export type KnownErrorCode = keyof typeof ERROR_TITLES;
/** Domain items add their own codes (DUPLICATE_*, INVALID_STATE_TRANSITION, ...); known ones get a fixed title. */
export type ErrorCode = KnownErrorCode | (string & {});

export interface FieldError {
  /** JSON Pointer into the request, e.g. "/registrationNo" or "/query/status". */
  path: string;
  code: string;
  message: string;
}

export interface Problem {
  type: string;
  title: string;
  status: number;
  code: ErrorCode;
  detail?: string;
  instance?: string;
  traceId: string;
  errors?: FieldError[];
  [extension: string]: unknown;
}

export interface AppErrorOptions {
  detail?: string;
  errors?: FieldError[];
  /** Seconds, sent as the Retry-After header (429, REQUEST_IN_PROGRESS). */
  retryAfter?: number;
  /** Extra Problem members, e.g. { checks } on readiness. Never put internals here. */
  extensions?: Record<string, unknown>;
  /** Extra response headers, e.g. WWW-Authenticate on 401. */
  headers?: Record<string, string>;
}

export class AppError extends Error {
  readonly detail?: string;
  readonly errors?: FieldError[];
  readonly retryAfter?: number;
  readonly extensions?: Record<string, unknown>;
  readonly headers?: Record<string, string>;

  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    options: AppErrorOptions = {},
  ) {
    super(options.detail ?? code);
    this.name = 'AppError';
    this.detail = options.detail;
    this.errors = options.errors;
    this.retryAfter = options.retryAfter;
    this.extensions = options.extensions;
    this.headers = options.headers;
  }
}

export const Errors = {
  malformed: (detail: string, errors?: FieldError[]) => new AppError(400, 'MALFORMED_REQUEST', { detail, errors }),
  invalidCursor: () => new AppError(400, 'INVALID_CURSOR', { detail: 'The cursor is invalid or does not match this query' }),
  unknownFilter: (errors: FieldError[]) =>
    new AppError(400, 'UNKNOWN_FILTER', { detail: `${errors.length} unknown query parameter(s)`, errors }),
  /** 401 with WWW-Authenticate (RFC 6750): `invalid_token` when a token was sent but rejected. */
  unauthenticated: (detail = 'Authentication is required', invalidToken = false) =>
    new AppError(401, 'UNAUTHENTICATED', {
      detail,
      headers: { 'WWW-Authenticate': invalidToken ? 'Bearer error="invalid_token"' : 'Bearer' },
    }),
  forbidden: (detail = 'You do not have permission to do this') => new AppError(403, 'FORBIDDEN', { detail }),
  productNotLicensed: (product: string) => new AppError(403, 'PRODUCT_NOT_LICENSED', { detail: `Your organisation does not have Vertex ${product === 'fm' ? 'FM' : 'Strata'}` }),
  /** Also used for resources that exist but are out of the caller's scope (prevents enumeration). */
  notFound: (detail = 'The resource was not found') => new AppError(404, 'NOT_FOUND', { detail }),
  versionConflict: () =>
    new AppError(409, 'VERSION_CONFLICT', { detail: 'The resource was changed by someone else; reload and retry' }),
  validation: (errors: FieldError[]) =>
    new AppError(422, 'VALIDATION_FAILED', {
      detail: `${errors.length} field${errors.length === 1 ? ' is' : 's are'} invalid`,
      errors,
    }),
};

export function problemType(code: string): string {
  return ERROR_BASE_URI + code.toLowerCase().replace(/_/g, '-');
}

export function problemTitle(code: string, status: number): string {
  return (ERROR_TITLES as Record<string, string>)[code] ?? defaultTitle(status);
}

function defaultTitle(status: number): string {
  if (status === 409) return 'Conflict';
  if (status === 422) return 'Unprocessable request';
  return status >= 500 ? ERROR_TITLES.INTERNAL : 'Request failed';
}
