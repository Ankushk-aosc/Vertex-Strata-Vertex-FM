/**
 * QA-D06: HTTP 405 and 415 (ERROR_MODEL.md).
 *  - 405 METHOD_NOT_ALLOWED: the path exists but not for this method (DELETE /me was 404 NOT_FOUND). The response
 *    carries `Allow` with the methods the path does accept.
 *  - 415 UNSUPPORTED_MEDIA_TYPE: every request body in OPENAPI.yaml is application/json. A body of another type
 *    (text/plain was parsed as a string and then failed validation with 422) is refused before parsing.
 */

/** Every registered route (from Fastify's onRoute hook), to tell "no such path" from "wrong method". */
export class RouteTable {
  private readonly routes: Array<{ method: string; pattern: RegExp }> = [];
  /** Methods of catch-all routes (CORS registers OPTIONS *): they never make a path exist, only add to Allow. */
  private readonly everywhere = new Set<string>();

  add(method: string | string[], url: string): void {
    for (const m of Array.isArray(method) ? method : [method]) {
      if (url === '*' || url === '/*') this.everywhere.add(m.toUpperCase());
      else this.routes.push({ method: m.toUpperCase(), pattern: toPattern(url) });
    }
  }

  /** The methods registered for a concrete path, sorted; empty when no route has this path. */
  allowed(path: string): string[] {
    const methods = new Set<string>();
    for (const r of this.routes) if (r.pattern.test(path)) methods.add(r.method);
    if (!methods.size) return [];
    for (const m of this.everywhere) methods.add(m);
    return [...methods].sort();
  }
}

/** Fastify route URL to a regex over concrete paths: `:param` is one segment, `*` the rest of the path. */
function toPattern(url: string): RegExp {
  const parts = url.split('/').map((seg) => {
    if (seg === '*') return '.*';
    if (seg.startsWith(':')) return '[^/]+';
    return seg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  });
  return new RegExp(`^${parts.join('/')}/?$`);
}

const METHODS_WITH_BODY = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** True when the request carries a body (a non-zero Content-Length, or a chunked one). */
export function hasBody(headers: Record<string, string | string[] | undefined>): boolean {
  const length = headers['content-length'];
  if (typeof length === 'string' && length.trim() !== '' && Number(length) > 0) return true;
  return typeof headers['transfer-encoding'] === 'string';
}

/** application/json or a +json type (e.g. application/merge-patch+json), with any parameters. */
export function isJsonMediaType(contentType: string | undefined): boolean {
  const type = (contentType ?? '').split(';')[0]!.trim().toLowerCase();
  return type === 'application/json' || /^application\/[a-z0-9.+-]+\+json$/.test(type);
}

/** 415 applies to methods that take a body and actually send one that is not JSON. */
export function isUnsupportedBody(method: string, headers: Record<string, string | string[] | undefined>): boolean {
  if (!METHODS_WITH_BODY.has(method.toUpperCase()) || !hasBody(headers)) return false;
  const ct = headers['content-type'];
  return !isJsonMediaType(typeof ct === 'string' ? ct : undefined);
}
