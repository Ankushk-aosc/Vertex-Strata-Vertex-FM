import type { HealthResponse } from '@vertex/contracts';
import { PageTitle } from '@vertex/ui';
import { useEffect, useState } from 'react';
import { FmConsole } from './fm/FmConsole';

type ApiState = { kind: 'loading' } | { kind: 'up'; health: HealthResponse } | { kind: 'down'; error: string };

/**
 * Vertex Operations Shell — Facility Management (FM) and Strata operations.
 */
export function App({ fetchHealth = defaultFetchHealth }: { fetchHealth?: () => Promise<HealthResponse> }) {
  const [api, setApi] = useState<ApiState>({ kind: 'loading' });
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    let cancelled = false;
    fetchHealth()
      .then((health) => !cancelled && setApi({ kind: 'up', health }))
      .catch((err: unknown) => {
        if (!cancelled) {
          setApi({ kind: 'down', error: err instanceof Error ? err.message : String(err) });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [fetchHealth, retryCount]);

  // If unreachable, automatically retry every 5 seconds until connected
  useEffect(() => {
    if (api.kind !== 'down') return;
    const timer = setTimeout(() => {
      setRetryCount((c) => c + 1);
    }, 5000);
    return () => clearTimeout(timer);
  }, [api.kind]);

  return (
    <div style={{ minHeight: '100vh', background: '#f8fafc', color: '#0f172a', fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif' }}>
      {/* Top Navbar */}
      <header
        style={{
          background: '#ffffff',
          borderBottom: '1px solid #e2e8f0',
          padding: '0.75rem 2rem',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <PageTitle>Vertex Strata + Vertex FM</PageTitle>
        </div>

        <div role="status" style={{ fontSize: '0.8125rem', color: '#64748b', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <span>API:</span>
          {api.kind === 'loading' && <span style={{ color: '#0284c7' }}>checking…</span>}
          {api.kind === 'up' && (
            <span style={{ color: '#166534', fontWeight: 600 }}>
              {api.health.status} ({api.health.service} {api.health.version})
            </span>
          )}
          {api.kind === 'down' && (
            <span style={{ color: '#b91c1c', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
              unreachable — {api.error}
              <button
                type="button"
                onClick={() => setRetryCount((c) => c + 1)}
                style={{
                  fontSize: '0.75rem',
                  padding: '0.1rem 0.4rem',
                  borderRadius: '4px',
                  border: '1px solid #f87171',
                  background: '#fee2e2',
                  color: '#991b1b',
                  cursor: 'pointer',
                }}
              >
                Retry
              </button>
            </span>
          )}
        </div>
      </header>

      {/* Main FM Workspace */}
      <main style={{ padding: '2rem 1.5rem' }}>
        <FmConsole />
      </main>
    </div>
  );
}

async function defaultFetchHealth(): Promise<HealthResponse> {
  const res = await fetch('/api/v1/health');
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as HealthResponse;
}
