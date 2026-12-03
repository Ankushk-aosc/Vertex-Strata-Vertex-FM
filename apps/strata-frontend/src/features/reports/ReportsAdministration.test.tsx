// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ReportsAdministration } from './ReportsAdministration';
import { resetMyPermissions } from '../../services/api/myPermissions';

/** Generous: the shared machine can be slow to render; the assertions are unchanged. */
const WAIT = { timeout: 15_000 };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

function serve(permissions: string[], routes: Record<string, unknown> = {}) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
    const path = new URL(String(input)).pathname.replace('/api/v1', '');
    if (path === '/me') return Promise.resolve(json({ membershipId: 'me-1', permissions }));
    if (path in routes) return Promise.resolve(json(routes[path]));
    return Promise.resolve(json({ detail: `unexpected ${path}` }, 500));
  });
}

const show = (ui: React.ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>);

beforeEach(() => {
  window.__VERTEX_CONFIG__ = { apiBaseUrl: 'http://api.test/api/v1' };
  resetMyPermissions();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('ReportsAdministration on the real API', { timeout: 60_000 }, () => {
  it('shows a no-access notice for users without platform.user.manage and never calls the members API', async () => {
    const f = serve(['strata.report.run']);
    show(<ReportsAdministration initialTab="users" />);
    await screen.findByText("You don't have access to this.", undefined, WAIT);
    expect(f.mock.calls.map((c) => new URL(String(c[0])).pathname)).not.toContain('/api/v1/identity/members');
    expect(screen.queryByText('Invite User')).toBeNull();
  });

  it('lists members from the API, hides actions on the signed-in user, and shows an empty invite state', async () => {
    serve(['platform.user.manage'], {
      '/roles': { data: [{ role: 'strata_manager', label: 'Strata manager', permissions: [] }] },
      '/identity/members': {
        data: [
          { membershipId: 'me-1', userId: 'u1', email: 'me@x.test', displayName: 'Me Admin', status: 'active', userStatus: 'active', roles: [], lastLoginAt: null, createdAt: '' },
          { membershipId: 'm-2', userId: 'u2', email: 'sam@x.test', displayName: 'Sam Manager', status: 'active', userStatus: 'active', roles: [{ role: 'strata_manager', scopeType: 'tenant', scopeId: null, approvalLimitCents: null }], lastLoginAt: null, createdAt: '' },
        ],
        nextCursor: null,
        hasMore: false,
      },
      '/identity/invites': { items: [] },
    });
    show(<ReportsAdministration initialTab="users" />);
    await screen.findByText('Sam Manager', undefined, WAIT);
    await waitFor(() => expect(screen.getAllByText('Deactivate')).toHaveLength(1), WAIT);
    expect(screen.getByText('Strata manager')).toBeTruthy();
    expect(screen.getByText('No pending invites.')).toBeTruthy();
    expect(screen.getByText('Invite User')).toBeTruthy();
  });

  it('states that statutory rules have no API instead of showing sample rules', async () => {
    serve([]);
    show(<ReportsAdministration initialTab="system" initialSubTab="rules" />);
    await screen.findByText("You don't have access to this.", undefined, WAIT);
    expect(screen.getByText(/not configurable yet/)).toBeTruthy();
  });

  it('hides the report runner without strata.report.run', async () => {
    serve([]);
    show(<ReportsAdministration initialTab="statements" />);
    await screen.findByText("You don't have access to this.", undefined, WAIT);
    expect(screen.queryByText(/Run Report/)).toBeNull();
  });
});
