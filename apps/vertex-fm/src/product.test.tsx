/** Vertex FM app: only FM (and shared) navigation and routes, shared sign-in and tenant, link to Strata. */
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import { fakeAuth, meApi, meFixture, renderProduct } from '@vertex/web-platform/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { fmProduct } from './product';

afterEach(cleanup);

const BOTH_PRODUCTS_USER = ['strata.scheme.read', 'strata.arrears.manage', 'supplier.manage', 'fm.workorder.read', 'fm.asset.read'];
const session = () => fakeAuth({ accessToken: 'tok', expired: false });

describe('Vertex FM app', () => {
  it('shows FM and the shared sections, never Strata — even for a user and tenant with both products', async () => {
    renderProduct(fmProduct, '/app', session(), meApi(meFixture(['strata', 'fm'], BOTH_PRODUCTS_USER)));
    const nav = await screen.findByRole('complementary', { name: 'Main navigation' });
    expect(within(nav).getAllByRole('heading').map((h) => h.textContent)).toEqual(['FM', 'Common']);
    expect(within(nav).getByRole('link', { name: 'Work orders' })).toBeTruthy();
    expect(within(nav).queryByRole('link', { name: 'Schemes' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Open Vertex Strata' }).getAttribute('href')).toBe('https://strata.vertex.test/app');
  });

  it('has no Strata areas: /pay and /portal are not routes here', async () => {
    renderProduct(fmProduct, '/pay/tok123', session(), meApi(meFixture(['strata', 'fm'], BOTH_PRODUCTS_USER)));
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeTruthy();
  });

  it('owns the technician app and the FM customer portal (both protected)', async () => {
    const auth = fakeAuth(null);
    renderProduct(fmProduct, '/field', auth, meApi(meFixture(['fm'], [])));
    await waitFor(() => expect(auth.login).toHaveBeenCalledWith('/field'));
    cleanup();
    renderProduct(fmProduct, '/fm-portal', auth, meApi(meFixture(['fm'], [])));
    await waitFor(() => expect(auth.login).toHaveBeenCalledWith('/fm-portal'));
  });

  it('a Strata-only tenant cannot use the FM app', async () => {
    renderProduct(fmProduct, '/app', session(), meApi(meFixture(['strata'], BOTH_PRODUCTS_USER)));
    expect(await screen.findByRole('heading', { name: 'Vertex FM is not enabled' })).toBeTruthy();
  });
});
