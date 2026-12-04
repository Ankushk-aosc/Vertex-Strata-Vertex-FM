/**
 * Shared helpers for Vertex Strata staff screens: permission gating, problem extraction, and scheme selector.
 */
import { ErrorState, NotFoundState, Skeleton, type ProblemLike } from '@vertex/shared-ui';
import { useApi, useQuery, useQueryClient } from '@vertex/web-platform';
import type { ReactNode } from 'react';

export interface SchemeOption {
  id: string;
  name: string;
  registrationNo: string;
  jurisdiction?: string;
  levyFrequency?: string;
  status?: string;
}

/**
 * The API problem from an error. A 422 lists what is wrong in errors[]; those field messages are added to `detail`
 * so every screen that shows `detail` also says which field failed (audit: 422 errors[] were hidden).
 */
export const problemOf = (e: unknown): ProblemLike => {
  if (!e || typeof e !== 'object') return { detail: String(e) };
  const p = e as ProblemLike;
  const fields = (p.errors ?? []).map((f) => `${f.path.replace(/^\//, '').replace(/\//g, ' › ') || 'request'}: ${f.message}`);
  if (fields.length === 0) return p;
  const base = p.detail ?? p.title ?? 'Validation failed';
  return { ...p, detail: `${base} — ${fields.join('; ')}` };
};

/**
 * Fetches every page of a cursor-paged list ({ data, nextCursor }) at the API's maximum page size, so pickers and
 * lot lists are not cut off at the default 25 (BACKEND_AUDIT B9). Stops after `maxPages` as a guard.
 */
export async function allPages<T>(fetchPage: (query: { limit: number; cursor?: string }) => Promise<{ data?: unknown; error?: unknown }>, maxPages = 50): Promise<T[]> {
  const out: T[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < maxPages; i++) {
    const { data, error } = await fetchPage({ limit: 100, ...(cursor ? { cursor } : {}) });
    if (error || !data) throw problemOf(error);
    const page = data as { data?: T[]; nextCursor?: string | null };
    out.push(...(page.data ?? []));
    if (!page.nextCursor) break;
    cursor = page.nextCursor;
  }
  return out;
}

/** Saves a file the API produced (report CSV/PDF) in the browser. */
export function saveFile(name: string, data: Blob) {
  const url = URL.createObjectURL(data);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function usePermissions(): Set<string> {
  const me = useQueryClient().getQueryData<{ permissions?: string[] }>(['me']);
  return new Set(me?.permissions ?? []);
}

/** The signed-in user's role names, from the cached GET /me. */
export function useRoleNames(): Set<string> {
  const me = useQueryClient().getQueryData<{ roles?: Array<{ role: string }> }>(['me']);
  return new Set((me?.roles ?? []).map((r) => r.role));
}

export function PermissionGate({ anyOf, children }: { anyOf: string[]; children: ReactNode }) {
  const perms = usePermissions();
  if (!anyOf.some((p) => perms.has(p))) return <NotFoundState />;
  return <>{children}</>;
}

export function SchemeSelector({
  schemeId,
  onSelect,
  label = 'Scheme',
}: {
  schemeId: string;
  onSelect: (id: string) => void;
  label?: string;
}) {
  const api = useApi();
  const schemes = useQuery({
    queryKey: ['strata', 'schemes', 'options'],
    queryFn: async () => {
      return allPages<SchemeOption>((query) => api.GET('/strata/schemes', { params: { query: query as never } }));
    },
  });

  if (schemes.isPending) return <Skeleton lines={1} label="Loading schemes" />;
  if (schemes.isError) return <ErrorState problem={problemOf(schemes.error)} onRetry={() => void schemes.refetch()} />;

  const list = schemes.data;
  const activeId = schemeId || list[0]?.id || '';

  return (
    <label className="inline-flex items-center gap-2 text-sm">
      <span className="font-medium text-heading">{label}</span>
      <select aria-label={label} value={activeId} onChange={(e) => onSelect(e.target.value)} className="vx-input py-1.5">
        {list.length === 0 && <option value="">No schemes</option>}
        {list.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name} ({s.registrationNo})
          </option>
        ))}
      </select>
    </label>
  );
}
