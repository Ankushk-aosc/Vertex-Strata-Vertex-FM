/**
 * Shared platform behaviour used by both product apps (VX-060): sign-in and deep links, licence and permission
 * aware menu, product-licence gate, link to the other product, runtime config, API client.
 */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryHistory } from '@tanstack/react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApi } from './api';
import { safeReturnTo } from './auth';
import { parseRuntimeConfig } from './config';
import { SHARED_SECTIONS, visibleMenu } from './menu';
import { ProductApp } from './ProductApp';
import { type ProductDefinition, placeholderArea } from './router';
import { TEST_CONFIG, fakeAuth, jsonFetch, meApi, meFixture, ok, renderProduct } from './testing';

afterEach(cleanup);

const TEST_PRODUCT: ProductDefinition = {
  product: 'strata',
  sections: [{ id: 'strata', label: 'Strata', products: ['strata'], items: [{ label: 'Arrears', to: '/app/strata/arrears', anyOf: ['strata.arrears.manage'] }] }],
  routes: (p) => ({ root: [placeholderArea(p, '/portal', 'Owner portal'), placeholderArea(p, '/pay/$token', 'Pay levy', { public: true })] }),
};
const PERMS = ['strata.arrears.manage', 'supplier.manage'];

describe('menu (INFORMATION_ARCHITECTURE.md: licensed product AND a permission in the area)', () => {
  const sections = [...TEST_PRODUCT.sections, ...SHARED_SECTIONS];
  it('shows the product section and the shared sections the user can use', () => {
    expect(visibleMenu(meFixture(['strata'], PERMS), sections).map((s) => s.id)).toEqual(['strata', 'common']);
  });
  it('hides a product section the tenant does not license, even with permissions', () => {
    expect(visibleMenu(meFixture(['fm'], PERMS), sections).map((s) => s.id)).toEqual(['common']);
  });
  it('hides sections and items without a permission', () => {
    expect(visibleMenu(meFixture(['strata', 'fm'], []), sections)).toEqual([]);
  });
});

describe('product shell', () => {
  it('E2E-SH-01 (component level): a signed-in user sees this product, the shared sections and the tenant', async () => {
    renderProduct(TEST_PRODUCT, '/app', fakeAuth({ accessToken: 'tok', expired: false }), meApi(meFixture(['strata'], PERMS)));
    const nav = await screen.findByRole('complementary', { name: 'Main navigation' });
    expect(within(nav).getByRole('link', { name: 'Vertex Strata' })).toBeTruthy();
    expect(within(nav).getByRole('link', { name: 'Arrears' })).toBeTruthy();
    expect(within(nav).getByRole('link', { name: 'Suppliers & compliance' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Switch tenant' }).textContent).toBe('Harbour Strata');
    expect(await screen.findByText(/Signed in to Harbour Strata as strata_manager/)).toBeTruthy();
    expect(screen.queryByRole('link', { name: /Open Vertex FM/ })).toBeNull();
  });

  it('links to the other product app (its own domain) when the tenant licenses both', async () => {
    renderProduct(TEST_PRODUCT, '/app', fakeAuth({ accessToken: 'tok', expired: false }), meApi(meFixture(['strata', 'fm'], PERMS)));
    const link = await screen.findByRole('link', { name: 'Open Vertex FM' });
    expect(link.getAttribute('href')).toBe('https://fm.vertex.test/app');
  });

  it('FT-SH-01: a tenant without this product gets the not-enabled page, with a way to the product it has', async () => {
    renderProduct(TEST_PRODUCT, '/app/strata/arrears', fakeAuth({ accessToken: 'tok', expired: false }), meApi(meFixture(['fm'], PERMS)));
    expect(await screen.findByRole('heading', { name: 'Vertex Strata is not enabled' })).toBeTruthy();
    expect(screen.queryByRole('complementary', { name: 'Main navigation' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Go to Vertex FM' }).getAttribute('href')).toBe('https://fm.vertex.test/app');
  });

  it('UI_CONSOLIDATION: skip link, breadcrumb for the current page, and a mobile menu that opens and closes with Escape', async () => {
    renderProduct(TEST_PRODUCT, '/app/strata/arrears', fakeAuth({ accessToken: 'tok', expired: false }), meApi(meFixture(['strata'], PERMS)));
    await screen.findByRole('complementary', { name: 'Main navigation' });
    expect(screen.getByRole('link', { name: 'Skip to main content' }).getAttribute('href')).toBe('#main-content');
    expect(document.getElementById('main-content')).toBeTruthy();
    const crumbs = screen.getByRole('navigation', { name: 'Breadcrumb' });
    expect(within(crumbs).getByText('Arrears').getAttribute('aria-current')).toBe('page');
    expect(within(crumbs).getByText('Strata')).toBeTruthy();

    const open = screen.getByRole('button', { name: 'Open menu' });
    expect(open.getAttribute('aria-expanded')).toBe('false');
    expect(open.getAttribute('aria-controls')).toBe('main-navigation');
    fireEvent.click(open);
    expect(open.getAttribute('aria-expanded')).toBe('true');
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(open.getAttribute('aria-expanded')).toBe('false'));
  });

  it('shows the unread count as a badge and in the accessible status, and sign-out stays a button', async () => {
    const fetchImpl = jsonFetch((req) => {
      const url = req.url.replace('https://api.vertex.test/api/v1', '');
      if (url === '/me') return ok(meFixture(['strata'], PERMS));
      if (url === '/notifications/unread-count') return ok({ unread: 3 });
      return ok({});
    });
    renderProduct(TEST_PRODUCT, '/app', fakeAuth({ accessToken: 'tok', expired: false }), fetchImpl);
    const status = await screen.findByRole('status', { name: 'Notifications: 3 unread' });
    expect(status.textContent).toBe('3');
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeTruthy();
  });

  it('BACKEND_AUDIT B13: the emailed invite link accepts the invite without a session, then offers sign-in', async () => {
    const sent: unknown[] = [];
    const fetchImpl = jsonFetch(((async (req: Request) => {
      if (req.url.endsWith('/identity/invites/accept') && req.method === 'POST') {
        sent.push(await req.json());
        return ok({ accepted: true, userId: 'u1', membershipId: 'm1', tenantId: 't1' });
      }
      return new Response(null, { status: 404 });
    }) as unknown) as (req: Request) => Response);
    renderProduct(TEST_PRODUCT, '/invite/accept?token=tok_abcdefghijklmnop', fakeAuth(null), fetchImpl);
    expect(await screen.findByText('Invitation accepted. Sign in to get started.')).toBeTruthy();
    expect(sent).toEqual([{ token: 'tok_abcdefghijklmnop' }]);
    expect(screen.getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe('/login?returnTo=%2Fapp');
  });

  it.each([
    [409, 'This invitation has already been used. Sign in to continue.'],
    [410, 'This invitation has expired. Ask your administrator to send a new one.'],
    [404, 'We couldn’t find this invitation. Check the link, or ask your administrator to send a new one.'],
  ])('BACKEND_AUDIT B13: an invite answered %i shows a clear message', async (status, message) => {
    const fetchImpl = jsonFetch(() => new Response(JSON.stringify({ title: 'x', status }), { status, headers: { 'content-type': 'application/problem+json' } }));
    renderProduct(TEST_PRODUCT, '/invite/accept?token=tok_abcdefghijklmnop', fakeAuth(null), fetchImpl);
    expect((await screen.findByRole('alert')).textContent).toBe(message);
  });

  it('P0-05: a staff user without two-step verification is sent to set it up, and comes back to the same page', async () => {
    const fetchImpl = jsonFetch((req) => {
      const url = req.url.replace('https://api.vertex.test/api/v1', '');
      if (url === '/me') return ok(meFixture(['strata'], PERMS));
      return new Response(JSON.stringify({ title: 'Two-step verification required', status: 403, code: 'MFA_REQUIRED' }), { status: 403, headers: { 'content-type': 'application/problem+json' } });
    });
    const auth = fakeAuth({ accessToken: 'tok', expired: false });
    const { history } = renderProduct(TEST_PRODUCT, '/app/strata/arrears?status=open', auth, fetchImpl);
    expect(await screen.findByRole('heading', { name: 'Two-step verification is required' })).toBeTruthy();
    expect(history.location.pathname).toBe('/mfa');
    fireEvent.click(screen.getByRole('button', { name: 'Set up authenticator app' }));
    expect(auth.verify).toHaveBeenCalledWith('/app/strata/arrears?status=open', 'enrol');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in again with authenticator' }));
    expect(auth.verify).toHaveBeenLastCalledWith('/app/strata/arrears?status=open', 'verify');
  });

  it('P0-05: a sensitive action without recent verification asks the user to sign in again (no enrolment offer)', async () => {
    const auth = fakeAuth({ accessToken: 'tok', expired: false });
    renderProduct(TEST_PRODUCT, '/mfa?reason=step-up&returnTo=%2Fapp%2Fstrata%2Fpayment-batches', auth, jsonFetch(() => ok({})));
    expect(await screen.findByRole('heading', { name: 'Confirm it’s you' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Set up authenticator app' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Sign in again with authenticator' }));
    expect(auth.verify).toHaveBeenCalledWith('/app/strata/payment-batches', 'verify');
  });

  it('P0-05: the two-step page never sends the user to an outside address', async () => {
    const auth = fakeAuth({ accessToken: 'tok', expired: false });
    renderProduct(TEST_PRODUCT, '/mfa?returnTo=https%3A%2F%2Fevil.example', auth, jsonFetch(() => ok({})));
    fireEvent.click(await screen.findByRole('button', { name: 'Sign in again with authenticator' }));
    expect(auth.verify).toHaveBeenCalledWith('/app', 'verify');
  });

  it('calls the API at the configured API_BASE_URL (a different origin from the app)', async () => {
    const fetchImpl = meApi(meFixture(['strata'], PERMS));
    renderProduct(TEST_PRODUCT, '/app', fakeAuth({ accessToken: 'tok', expired: false }), fetchImpl);
    await screen.findByRole('complementary', { name: 'Main navigation' });
    const urls = fetchImpl.mock.calls.map(([input]) => (input instanceof Request ? input.url : String(input)));
    expect(urls).toContain('https://api.vertex.test/api/v1/me');
  });

  it('expired session on a deep link → redirected to sign-in with that deep link', async () => {
    const auth = fakeAuth({ accessToken: 'old', expired: true });
    renderProduct(TEST_PRODUCT, '/app/strata/arrears?status=open', auth, jsonFetch(() => ok({})));
    await waitFor(() => expect(auth.login).toHaveBeenCalledWith('/app/strata/arrears?status=open'));
    expect(screen.getByRole('status').textContent).toMatch(/Redirecting to sign in/);
  });

  it('a 401 from the API mid-session also goes back to sign-in for the current page', async () => {
    const auth = fakeAuth({ accessToken: 'revoked', expired: false });
    renderProduct(TEST_PRODUCT, '/app/strata/arrears', auth, jsonFetch(() => new Response(JSON.stringify({ code: 'UNAUTHENTICATED' }), { status: 401 })));
    await waitFor(() => expect(auth.login).toHaveBeenCalledWith('/app/strata/arrears'));
  });

  it('after sign-in the callback returns the user to the original deep link', async () => {
    const auth = fakeAuth({ accessToken: 'tok', expired: false }, '/app/strata/arrears?status=open');
    const history = createMemoryHistory({ initialEntries: ['/auth/callback?code=x&state=y'] });
    render(<ProductApp definition={TEST_PRODUCT} config={TEST_CONFIG} auth={auth} fetch={meApi(meFixture(['strata'], PERMS))} history={history} />);
    await waitFor(() => expect(history.location.pathname).toBe('/app/strata/arrears'));
    expect(history.location.search).toBe('?status=open');
  });

  it('QA: a failed sign-in return explains itself and offers a fresh sign-in (no dead end)', async () => {
    const auth = fakeAuth(null);
    auth.completeLogin = vi.fn(async () => {
      throw new Error('No matching state found in storage');
    });
    const history = createMemoryHistory({ initialEntries: ['/auth/callback?code=forged&state=forged'] });
    render(<ProductApp definition={TEST_PRODUCT} config={TEST_CONFIG} auth={auth} fetch={meApi(meFixture(['strata'], PERMS))} history={history} />);
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('couldn’t finish signing you in');
    expect(alert.textContent).not.toContain('No matching state');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in again' }));
    expect(auth.login).toHaveBeenCalledWith('/app');
  });

  it("product areas: public routes need no session, protected ones do", async () => {
    const auth = fakeAuth(null);
    renderProduct(TEST_PRODUCT, '/pay/abc123', auth, jsonFetch(() => ok({})));
    expect(await screen.findByRole('heading', { name: 'Pay levy' })).toBeTruthy();
    expect(auth.login).not.toHaveBeenCalled();
    cleanup();
    renderProduct(TEST_PRODUCT, '/portal', auth, jsonFetch(() => ok({})));
    await waitFor(() => expect(auth.login).toHaveBeenCalledWith('/portal'));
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

describe('runtime config (no domain is compiled in)', () => {
  const raw = { apiBaseUrl: 'https://api.example.com/api/v1/', authBaseUrl: 'https://auth.example.com', oidcClientId: 'vertex-strata', strataAppUrl: 'https://strata.example.com', fmAppUrl: 'https://fm.example.com' };
  it('builds the OIDC authority from AUTH_BASE_URL and trims trailing slashes', () => {
    expect(parseRuntimeConfig(raw)).toEqual({
      apiBaseUrl: 'https://api.example.com/api/v1',
      oidcAuthority: 'https://auth.example.com/realms/vertex',
      oidcClientId: 'vertex-strata',
      appUrls: { strata: 'https://strata.example.com', fm: 'https://fm.example.com' },
    });
  });
  it.each([
    [undefined, /not loaded/],
    [{ ...raw, apiBaseUrl: '/api/v1' }, /apiBaseUrl must be an absolute URL/],
    [{ ...raw, fmAppUrl: '' }, /missing fmAppUrl/],
    [{ ...raw, oidcClientId: '' }, /missing oidcClientId/],
    [{ ...raw, authBaseUrl: 'javascript:alert(1)' }, /must be http/],
  ])('rejects a misconfiguration %#', (input, message) => expect(() => parseRuntimeConfig(input)).toThrow(message));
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

describe('product-supplied shell and sign-in page (FE-01)', () => {
  const CUSTOM: ProductDefinition = {
    ...TEST_PRODUCT,
    shell: ({ me, onLogout }) => (
      <div>
        <p>Custom shell for {me.user?.name}</p>
        <button type="button" onClick={onLogout}>
          Leave
        </button>
      </div>
    ),
    loginScreen: ({ product, onSignIn }) => (
      <button type="button" onClick={onSignIn}>
        Sign in to {product}
      </button>
    ),
  };

  it('renders the product shell with the signed-in user, and its sign-out reaches the identity provider', async () => {
    const auth = fakeAuth({ accessToken: 'tok', expired: false });
    renderProduct(CUSTOM, '/app', auth, meApi(meFixture(['strata'], PERMS)));
    expect(await screen.findByText('Custom shell for Sam Manager')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Leave' }));
    await waitFor(() => expect(auth.logout).toHaveBeenCalled());
  });

  it('shows the sign-in page instead of redirecting; its button signs in and returns to the deep link', async () => {
    const auth = fakeAuth(null);
    renderProduct(CUSTOM, '/app/strata/arrears', auth, meApi(meFixture(['strata'], PERMS)));
    const button = await screen.findByRole('button', { name: 'Sign in to strata' });
    expect(auth.login).not.toHaveBeenCalled();
    fireEvent.click(button);
    await waitFor(() => expect(auth.login).toHaveBeenCalledWith('/app/strata/arrears'));
  });
});

describe('sign-out ends the server session (audit: logout never called POST /me/logout)', () => {
  it('posts /me/logout before the identity-provider sign-out', async () => {
    const calls: string[] = [];
    const auth = fakeAuth({ accessToken: 'tok', expired: false });
    auth.logout = vi.fn(async () => {
      calls.push('idp');
    });
    const fetchImpl = jsonFetch((req) => {
      if (req.url.endsWith('/me')) return ok(meFixture(['strata'], PERMS));
      if (req.url.endsWith('/me/logout') && req.method === 'POST') {
        calls.push('api');
        return ok({ loggedOut: true, keycloakRevoked: true });
      }
      return new Response(null, { status: 404 });
    });
    renderProduct(TEST_PRODUCT, '/app', auth, fetchImpl);
    fireEvent.click(await screen.findByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(calls).toEqual(['api', 'idp']));
  });
});
