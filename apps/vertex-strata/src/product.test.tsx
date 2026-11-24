/** Vertex Strata app: only Strata (and shared) navigation and routes, shared sign-in and tenant, link to FM. */
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import { fakeAuth, meApi, meFixture, renderProduct } from '@vertex/web-platform/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { strataProduct } from './product';

afterEach(cleanup);

const BOTH_PRODUCTS_USER = ['strata.scheme.read', 'strata.arrears.manage', 'supplier.manage', 'fm.workorder.read', 'fm.asset.read'];
const session = () => fakeAuth({ accessToken: 'tok', expired: false });

describe('Vertex Strata app', () => {
  it('shows Strata and the shared sections, never FM — even for a user and tenant with both products', async () => {
    renderProduct(strataProduct, '/app', session(), meApi(meFixture(['strata', 'fm'], BOTH_PRODUCTS_USER)));
    const nav = await screen.findByRole('complementary', { name: 'Main navigation' });
    expect(within(nav).getAllByRole('heading').map((h) => h.textContent)).toEqual(['Strata', 'Common']);
    expect(within(nav).getByRole('link', { name: 'Schemes' })).toBeTruthy();
    expect(within(nav).queryByRole('link', { name: 'Work orders' })).toBeNull();
    // Same user, same tenant, other product: a link to the FM app on its own domain.
    expect(screen.getByRole('link', { name: 'Open Vertex FM' }).getAttribute('href')).toBe('https://fm.vertex.test/app');
  });

  it('has no FM areas: /field is not a route here', async () => {
    renderProduct(strataProduct, '/field', session(), meApi(meFixture(['strata', 'fm'], BOTH_PRODUCTS_USER)));
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeTruthy();
  });

  it('owns the owner portal (protected) and pay links (public)', async () => {
    const auth = fakeAuth(null);
    renderProduct(strataProduct, '/pay/tok123', auth, meApi(meFixture(['strata'], [])));
    expect(await screen.findByRole('heading', { name: 'Pay levy' })).toBeTruthy();
    cleanup();
    renderProduct(strataProduct, '/portal', auth, meApi(meFixture(['strata'], [])));
    await waitFor(() => expect(auth.login).toHaveBeenCalledWith('/portal'));
  });

  it('an FM-only tenant cannot use the Strata app', async () => {
    renderProduct(strataProduct, '/app', session(), meApi(meFixture(['fm'], BOTH_PRODUCTS_USER)));
    expect(await screen.findByRole('heading', { name: 'Vertex Strata is not enabled' })).toBeTruthy();
  });
});
