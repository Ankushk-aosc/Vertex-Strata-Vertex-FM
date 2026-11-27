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

export const problemOf = (e: unknown): ProblemLike =>
  e && typeof e === 'object' ? (e as ProblemLike) : { detail: String(e) };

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
      const { data, error } = await api.GET('/strata/schemes');
      if (error || !data) throw problemOf(error);
      return ((data as { data?: SchemeOption[] }).data ?? []) as SchemeOption[];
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
