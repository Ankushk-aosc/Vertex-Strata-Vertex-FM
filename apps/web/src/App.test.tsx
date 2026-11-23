/** VX-060 acceptance: login → role/licence-aware menu; expired session → login → back to the deep link. */
import { createMemoryHistory } from '@tanstack/react-router';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import type { Me } from '@vertex/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { createApi } from './api/client';
import { type Auth, type Session, safeReturnTo } from './auth/auth';
import { visibleMenu } from './shell/menu';

afterEach(cleanup);

const STRATA_MANAGER_PERMS = ['strata.scheme.read', 'strata.levy.issue', 'strata.arrears.manage', 'strata.ledger.read', 'supplier.manage', 'fm.workorder.read'];
const me = (products: string[], permissions = STRATA_MANAGER_PERMS): Me => ({
  user: { id: 'u1', name: 'Sam Manager', email: 'sam@example.test' },
  tenant: { id: 't1', name: 'Harbour Strata', products },
  membershipId: 'm1',
  roles: [{ role: 'strata_manager', scopeType: 'tenant', scopeId: null }],
  permissions,
  tenants: [
    { id: 't1', name: 'Harbour Strata', slug: 'harbour', products },
    { id: 't2', name: 'Other Co', slug: 'other', products: ['fm'] },
  ],
});

function fakeAuth(session: Session | null): Auth & { login: ReturnType<typeof vi.fn> } {
  return {
    session: vi.fn(async () => session),
    login: vi.fn(async () => {}),
    completeLogin: vi.fn(async () => '/app/strata/arrears?status=open'),
    refresh: vi.fn(async () => {}),
    logout: vi.fn(async () => {}),
  };
}

const jsonFetch = (handler: (req: Request) => Response) => vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => handler(input instanceof Request ? input : new Request(new URL(String(input), 'http://localhost'), init)));
const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });

function renderAt(path: string, auth: Auth, fetchImpl: typeof fetch) {
  return render(<App auth={auth} fetch={fetchImpl} history={createMemoryHistory({ initialEntries: [path] })} />);
}

describe('menu (INFORMATION_ARCHITECTURE.md: licensed product AND a permission in the area)', () => {
  it('shows Strata and hides FM when the tenant licenses only Strata', () => {
    const ids = visibleMenu(me(['strata'])).map((s) => s.id);
    expect(ids).toEqual(['strata', 'common']);
  });

  it('hides Strata when the tenant licenses only FM, even if the user holds Strata permissions', () => {
    const sections = visibleMenu(me(['fm']));
    expect(sections.map((s) => s.id)).toEqual(['fm', 'common']);
    expect(sections[0]!.items.map((i) => i.label)).toEqual(['Ops centre', 'Work orders']);
  });

  it('hides a licensed section when the user has no permission in it, and items they cannot use', () => {
    const sections = visibleMenu(me(['strata', 'fm'], ['fm.workorder.read', 'fm.workorder.assign']));
    expect(sections.map((s) => s.id)).toEqual(['fm']);
    expect(sections[0]!.items.map((i) => i.label)).toEqual(['Ops centre', 'Work orders', 'Dispatch']);
    expect(visibleMenu(me(['strata', 'fm'], []))).toEqual([]);
  });
});

describe('App shell', () => {
  it('E2E-SH-01 (component level): a signed-in staff user sees the role-appropriate menu for a Strata-only tenant', async () => {
    const auth = fakeAuth({ accessToken: 'tok', expired: false });
    const fetchImpl = jsonFetch((req) => {
      expect(req.headers.get('authorization')).toBe('Bearer tok');
      return new URL(req.url).pathname === '/api/v1/me' ? ok(me(['strata'])) : new Response(null, { status: 404 });
    });
    renderAt('/app', auth, fetchImpl);
    const nav = await screen.findByRole('complementary', { name: 'Main navigation' });
    expect(within(nav).getByRole('heading', { name: 'Strata' })).toBeTruthy();
    expect(within(nav).queryByRole('heading', { name: 'FM' })).toBeNull();
    expect(within(nav).getByRole('link', { name: 'Arrears' })).toBeTruthy();
    expect(within(nav).queryByRole('link', { name: 'Meetings' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Switch tenant' }).textContent).toBe('Harbour Strata');
    expect(await screen.findByText(/Signed in to Harbour Strata as strata_manager/)).toBeTruthy();
  });

  it('expired session on a deep link → redirected to sign-in with that deep link', async () => {
    const auth = fakeAuth({ accessToken: 'old', expired: true });
    renderAt('/app/strata/arrears?status=open', auth, jsonFetch(() => ok({})));
    await waitFor(() => expect(auth.login).toHaveBeenCalledWith('/app/strata/arrears?status=open'));
    expect(screen.getByRole('status').textContent).toMatch(/Redirecting to sign in/);
  });

  it('a 401 from the API mid-session also goes back to sign-in for the current page', async () => {
    const auth = fakeAuth({ accessToken: 'revoked', expired: false });
    renderAt('/app/fm/work-orders', auth, jsonFetch(() => new Response(JSON.stringify({ code: 'UNAUTHENTICATED' }), { status: 401 })));
    await waitFor(() => expect(auth.login).toHaveBeenCalledWith('/app/fm/work-orders'));
  });

  it('after sign-in the callback returns the user to the original deep link', async () => {
    const auth = fakeAuth({ accessToken: 'tok', expired: false });
    const history = createMemoryHistory({ initialEntries: ['/auth/callback?code=x&state=y'] });
    render(<App auth={auth} fetch={jsonFetch(() => ok(me(['strata'])))} history={history} />);
    await waitFor(() => expect(history.location.pathname).toBe('/app/strata/arrears'));
    expect(history.location.search).toBe('?status=open');
  });

  it('public pay links do not require a session; portal areas do', async () => {
    const auth = fakeAuth(null);
    renderAt('/pay/abc123', auth, jsonFetch(() => ok({})));
    expect(await screen.findByRole('heading', { name: 'Pay levy' })).toBeTruthy();
    expect(auth.login).not.toHaveBeenCalled();
    cleanup();
    renderAt('/field', auth, jsonFetch(() => ok({})));
    await waitFor(() => expect(auth.login).toHaveBeenCalledWith('/field'));
  });
});

describe('safeReturnTo (no open redirect)', () => {
  it.each([
    ['/app/strata/schemes?x=1', '/app/strata/schemes?x=1'],
    ['//evil.example', '/app'],
    ['/\\evil.example', '/app'],
    ['https://evil.example', '/app'],
    ['/auth/callback', '/app'],
    [undefined, '/app'],
  ])('%s → %s', (input, expected) => expect(safeReturnTo(input)).toBe(expected));
});

describe('generated API client', () => {
  it('sends the bearer token and calls onUnauthenticated on 401', async () => {
    const onUnauthenticated = vi.fn();
    const api = createApi({ auth: fakeAuth({ accessToken: 't', expired: false }), onUnauthenticated, baseUrl: 'http://api.test/api/v1', fetch: jsonFetch(() => new Response('{}', { status: 401 })) });
    const res = await api.GET('/me');
    expect(res.response.status).toBe(401);
    expect(onUnauthenticated).toHaveBeenCalledOnce();
  });
});
