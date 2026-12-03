// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, configure, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { TenantProvider } from '../../contexts/TenantContext';
import { resetMyPermissions } from '../../services/api/myPermissions';
import { CommunicationEngagement } from './CommunicationEngagement';
import { OwnerPortal } from './OwnerPortal';

vi.mock('../../services/auth/oidc', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/auth/oidc')>()),
  getAccessToken: () => Promise.resolve('test-token'),
}));

// The shared dev machine is slow under load: allow the API round trips time to settle.
configure({ asyncUtilTimeout: 20_000 });
vi.setConfig({ testTimeout: 90_000 });

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

/** Answers GET /me with the permissions and each listed path with its body; anything else is a 500. */
function serve(permissions: string[], routes: Record<string, unknown> = {}) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
    const path = new URL(String(input)).pathname.replace('/api/v1', '');
    if (path === '/me') return Promise.resolve(json({ permissions }));
    if (path in routes) return Promise.resolve(json(routes[path]));
    return Promise.resolve(json({ detail: `unexpected ${path}` }, 500));
  });
}
const paths = (f: ReturnType<typeof serve>) => f.mock.calls.map((c) => new URL(String(c[0])).pathname.replace('/api/v1', ''));
const show = (ui: React.ReactElement) =>
  render(
    <TenantProvider>
      <MemoryRouter>{ui}</MemoryRouter>
    </TenantProvider>
  );

beforeEach(() => {
  window.__VERTEX_CONFIG__ = { apiBaseUrl: 'http://api.test/api/v1' };
  resetMyPermissions();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const scheme = { id: 's1', name: 'Harbour View', registrationNo: 'SP1' };

describe('Communications on the real API', () => {
  it('shows a no-access notice without strata.campaign.send and never asks for campaigns', async () => {
    const f = serve(['strata.wall.post'], { '/strata/schemes': { data: [scheme] } });
    show(<CommunicationEngagement initialTab="comms" />);
    await screen.findByText(/You don't have access to this/);
    expect(paths(f)).not.toContain('/strata/campaigns');
    expect(screen.queryByText('New Campaign')).toBeNull();
  });

  it('lists campaigns from the API with a clean empty state', async () => {
    serve(['strata.campaign.send'], { '/strata/schemes': { data: [scheme] }, '/strata/campaigns': { data: [] } });
    show(<CommunicationEngagement initialTab="comms" />);
    await screen.findByText('No campaigns yet.');
    expect(screen.getByText('New Campaign')).toBeTruthy();
  });

  it('opens a draft and only offers Send after a test send', async () => {
    const c = { id: 'c1', name: 'Pool closure', subject: 'Pool', body: 'Closed Monday', category: 'operational', channels: ['email'], audience: { schemeIds: ['s1'], roles: ['owner'] }, status: 'draft', testedAt: null, sentAt: null, createdAt: null, updatedAt: null };
    serve(['strata.campaign.send'], { '/strata/schemes': { data: [scheme] }, '/strata/campaigns': { data: [c] }, '/strata/campaigns/c1': { ...c, delivery: { sent: 0, failed: 0, optedOut: 0, recipients: [] } } });
    show(<CommunicationEngagement initialTab="comms" />);
    fireEvent.click(await screen.findByText('Pool closure'));
    const send = await screen.findByRole('button', { name: 'Send campaign' });
    expect((send as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('Owners · Harbour View', { selector: 'dd' })).toBeTruthy();
  });

  it('shows the scheme wall without moderation controls for a member', async () => {
    serve(['strata.wall.post'], {
      '/strata/schemes': { data: [scheme] },
      '/strata/schemes/s1/wall': { moderator: false, data: [{ id: 'p1', schemeId: 's1', wall: 'community', authorContactId: 'k', authorName: 'Ann Lee', body: 'Lift fixed', pinned: false, createdAt: '2026-12-01T00:00:00Z' }] },
    });
    show(<CommunicationEngagement initialTab="portal" />);
    await screen.findByText('Lift fixed');
    expect(screen.getByText('Report')).toBeTruthy();
    expect(screen.queryByText('Hide')).toBeNull();
  });
});

describe('Owner Portal on the real API', () => {
  const home = {
    asAt: '2026-12-03',
    currency: 'AUD',
    lots: [{ lotId: 'l1', lotNumber: '7', unitLabel: '7A', schemeId: 's1', schemeName: 'Harbour View', relation: 'owner', crn: '000123', outstanding: { amountCents: 123450, currency: 'AUD' }, overdue: { amountCents: 0, currency: 'AUD' }, nextDueDate: '2027-01-01', openCharges: 1, canPay: true }],
    committee: [],
  };

  it('shows the lot balance from /portal/home and hides Pay without strata.payment.create', async () => {
    const f = serve(['strata.scheme.read'], { '/portal/home': home });
    show(<OwnerPortal />);
    await screen.findByText(/1 open charge/);
    expect(screen.queryByText('Pay now')).toBeNull();
    expect(screen.queryByText('Committee Approvals')).toBeNull();
    expect(paths(f)).not.toContain('/strata/my-meetings');
  });

  it('offers Pay to an owner who may pay, and shows the ballot', async () => {
    serve(['strata.scheme.read', 'strata.payment.create', 'strata.vote.cast'], {
      '/portal/home': home,
      '/strata/my-meetings': { data: [{ id: 'm1', schemeId: 's1', type: 'agm', scheduledAt: '2026-12-10T08:00:00Z', mode: 'online', location: null, videoLink: null, recordDate: null, quorumPct: 25, status: 'open' }] },
      '/strata/meetings/m1/ballot': {
        meeting: { id: 'm1', schemeId: 's1', type: 'agm', scheduledAt: '2026-12-10T08:00:00Z', mode: 'online', location: null, videoLink: null, recordDate: null, quorumPct: 25, status: 'open' },
        lots: [{ lotId: 'l1', lotNumber: '7', viaProxy: false }],
        motions: [{ id: 'mo1', number: 1, title: 'Adopt the budget', body: null, resolutionType: 'ordinary', secretBallot: false, status: 'open', result: null, myVotes: [{ lotId: 'l1', choice: null }] }],
      },
    });
    show(<OwnerPortal />);
    expect(await screen.findByText('Pay now')).toBeTruthy();
    fireEvent.click(screen.getByText('Meetings & Vote'));
    await screen.findByText('Motion 1: Adopt the budget');
    await waitFor(() => expect(screen.getByRole('button', { name: 'For' })).toBeTruthy());
  });

  it('shows a no-access notice to a user without strata.scheme.read', async () => {
    const f = serve([]);
    show(<OwnerPortal />);
    await screen.findByText(/You don't have access to this/);
    expect(paths(f)).not.toContain('/portal/home');
  });
});
