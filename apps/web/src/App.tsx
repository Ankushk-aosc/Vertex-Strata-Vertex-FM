import type { HealthResponse } from '@vertex/contracts';
import { PageTitle } from '@vertex/ui';
import { useEffect, useState } from 'react';

type ApiState = { kind: 'loading' } | { kind: 'up'; health: HealthResponse } | { kind: 'down'; error: string };

/**
 * Placeholder shell for VX-001. OIDC login, role-aware navigation and the generated API client arrive in VX-060.
 */
export function App({ fetchHealth = defaultFetchHealth }: { fetchHealth?: () => Promise<HealthResponse> }) {
  const [api, setApi] = useState<ApiState>({ kind: 'loading' });

  useEffect(() => {
    let cancelled = false;
    fetchHealth()
      .then((health) => !cancelled && setApi({ kind: 'up', health }))
      .catch((err: unknown) => !cancelled && setApi({ kind: 'down', error: err instanceof Error ? err.message : String(err) }));
    return () => {
      cancelled = true;
    };
  }, [fetchHealth]);

  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', padding: '2rem', maxWidth: 640 }}>
      <PageTitle>Vertex Strata + Vertex FM</PageTitle>
      <p>Independent proof of concept. Development skeleton.</p>
      <p role="status">
        API:{' '}
        {api.kind === 'loading' && 'checking…'}
        {api.kind === 'up' && `${api.health.status} (${api.health.service} ${api.health.version})`}
        {api.kind === 'down' && `unreachable — ${api.error}`}
      </p>
    </main>
  );
}

async function defaultFetchHealth(): Promise<HealthResponse> {
  const res = await fetch('/api/v1/health');
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as HealthResponse;
}
