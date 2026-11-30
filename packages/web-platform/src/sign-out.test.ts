/** QA-D19: a product's onSignOut runs on every sign-out, and never blocks signing out. */
import { describe, expect, it, vi } from 'vitest';
import { withSignOut } from './ProductApp';
import { fakeAuth } from './testing';

describe('withSignOut', () => {
  it('runs onSignOut before the identity-provider sign-out; everything else is the same auth', async () => {
    const auth = fakeAuth({ accessToken: 't', expired: false });
    const order: string[] = [];
    vi.mocked(auth.logout).mockImplementation(async () => void order.push('logout'));
    const wrapped = withSignOut(auth, () => order.push('clear'));
    await wrapped.logout();
    expect(order).toEqual(['clear', 'logout']);
    expect(await wrapped.session()).toEqual({ accessToken: 't', expired: false });
    await wrapped.login('/app');
    expect(auth.login).toHaveBeenCalledWith('/app');
  });

  it('still signs out when onSignOut throws', async () => {
    const auth = fakeAuth(null);
    const wrapped = withSignOut(auth, () => {
      throw new Error('storage blocked');
    });
    await expect(wrapped.logout()).rejects.toThrow('storage blocked');
    expect(auth.logout).toHaveBeenCalledTimes(1);
  });

  it('without onSignOut the auth is returned as is', () => {
    const auth = fakeAuth(null);
    expect(withSignOut(auth, undefined)).toBe(auth);
    expect(vi.isMockFunction(auth.logout)).toBe(true);
  });
});
