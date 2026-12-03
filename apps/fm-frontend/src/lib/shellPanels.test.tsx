// @vitest-environment jsdom
/** The app shell's search modal and notification centre against GET /search and /notifications (fetch mocked). */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, configure, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { GlobalSearchModal } from '../components/layout/GlobalSearchModal';
import { NotificationCentre } from '../components/layout/NotificationCentre';

vi.mock('./oidc', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./oidc')>()),
  getAccessToken: () => Promise.resolve('test-token'),
}));

// The shared dev machine is slow under load: allow the API round trips time to settle.
configure({ asyncUtilTimeout: 20_000 });
vi.setConfig({ testTimeout: 90_000 });

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
type Handler = (url: URL, init?: RequestInit) => Response;
const serve = (handler: Handler) => vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => Promise.resolve(handler(new URL(String(input)), init)));

function Where() {
  const loc = useLocation();
  return <div data-testid="where">{loc.pathname + loc.search}</div>;
}
const show = (ui: React.ReactElement) =>
  render(
    <MemoryRouter initialEntries={['/app/home']}>
      <Routes>
        <Route path="*" element={<>{ui}<Where /></>} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  window.__VERTEX_CONFIG__ = { apiBaseUrl: 'http://api.test/api/v1' };
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('GlobalSearchModal (FM)', () => {
  it('shows quick navigation and does not call the API for under 2 characters', async () => {
    const f = serve(() => json({ items: [] }));
    show(<GlobalSearchModal isOpen onClose={() => {}} />);
    expect(screen.getByText('Quick navigation')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Search', { selector: 'input' }), { target: { value: 'a' } });
    await new Promise((r) => setTimeout(r, 400));
    expect(f).not.toHaveBeenCalled();
  });

  it('debounces typing into one GET /search, groups results by type and navigates to the record', async () => {
    const f = serve((url) =>
      url.pathname.endsWith('/search')
        ? json({ items: [
            { entityType: 'asset', entityId: 'a1', title: 'Harbour lift', subtitle: 'AST-1', score: 0.5 },
            { entityType: 'work_order', entityId: 'w1', title: 'Harbour View leak', subtitle: 'WO-1', score: 0.4 },
            { entityType: 'scheme', entityId: 's1', title: 'Harbour Strata', subtitle: null, score: 0.3 },
          ] })
        : json({ detail: 'unexpected' }, 500),
    );
    const onClose = vi.fn();
    show(<GlobalSearchModal isOpen onClose={onClose} />);
    const input = screen.getByLabelText('Search', { selector: 'input' });
    fireEvent.change(input, { target: { value: 'ha' } });
    fireEvent.change(input, { target: { value: 'har' } });
    fireEvent.change(input, { target: { value: 'harb' } });
    await screen.findByText('Harbour View leak');
    expect(f).toHaveBeenCalledTimes(1);
    expect(new URL(String(f.mock.calls[0][0])).searchParams.get('q')).toBe('harb');
    expect(screen.getByText('Work orders')).toBeTruthy();
    expect(screen.getByText('Assets')).toBeTruthy();
    // Schemes have no FM screen: shown, but not a link.
    expect(screen.getByText('Harbour Strata').closest('button')).toBeNull();
    fireEvent.click(screen.getByText('Harbour lift'));
    expect(screen.getByTestId('where').textContent).toBe('/app/fm/assets/a1');
    expect(onClose).toHaveBeenCalled();
  });

  it('shows a clean empty state and a short error message', async () => {
    let fail = false;
    serve(() => (fail ? json({ detail: 'Search is unavailable' }, 503) : json({ items: [] })));
    show(<GlobalSearchModal isOpen onClose={() => {}} />);
    const input = screen.getByLabelText('Search', { selector: 'input' });
    fireEvent.change(input, { target: { value: 'zzz' } });
    await screen.findByText('No matching records found for "zzz".');
    fail = true;
    fireEvent.change(input, { target: { value: 'zzzz' } });
    expect((await screen.findByRole('alert')).textContent).toBe('Search is unavailable');
  });
});

describe('NotificationCentre (FM)', () => {
  const notes = [
    { id: 'n1', channel: 'in_app', templateKey: 'fm.workorder.assigned', title: 'Work order assigned', body: 'WO-1 assigned', data: { workOrderId: 'w1' }, status: 'sent', createdAt: '2026-12-01T00:00:00Z', read: false },
    { id: 'n2', channel: 'in_app', templateKey: 'fm.workorder.completed', title: null, body: null, data: {}, status: 'sent', createdAt: '2026-11-30T00:00:00Z', read: true },
  ];

  it('lists the caller notifications with the unread count; opening one marks it read and goes to its work order', async () => {
    const f = serve((url, init) => {
      if (url.pathname.endsWith('/notifications') && (!init?.method || init.method === 'GET')) return json({ data: notes, unread: 1 });
      if (url.pathname.endsWith('/notifications/n1/read')) return json({ ...notes[0], read: true });
      if (url.pathname.endsWith('/notifications/read-all')) return json({ updated: 0 });
      return json({ detail: 'unexpected' }, 500);
    });
    show(<NotificationCentre isOpen onClose={() => {}} />);
    await screen.findByText('Work order assigned');
    expect(screen.getByText('Fm workorder completed')).toBeTruthy();
    expect(screen.getByText('1 unread')).toBeTruthy();
    expect(new URL(String(f.mock.calls[0][0])).searchParams.get('limit')).toBe('20');
    fireEvent.click(screen.getByText('Work order assigned'));
    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/app/fm/work-orders/w1'));
    expect(f.mock.calls.some((c) => String(c[0]).endsWith('/notifications/n1/read') && c[1]?.method === 'POST')).toBe(true);
  });

  it('marks all read through POST /notifications/read-all', async () => {
    const f = serve((url, init) => {
      if (url.pathname.endsWith('/notifications/read-all')) return json({ updated: 1 });
      if (url.pathname.endsWith('/notifications') && (!init?.method || init.method === 'GET')) return json({ data: notes, unread: 1 });
      return json({ detail: 'unexpected' }, 500);
    });
    show(<NotificationCentre isOpen onClose={() => {}} />);
    await screen.findByText('1 unread');
    fireEvent.click(screen.getByText('Mark all read'));
    await waitFor(() => expect(screen.queryByText('1 unread')).toBeNull());
    expect(f.mock.calls.some((c) => String(c[0]).endsWith('/notifications/read-all') && c[1]?.method === 'POST')).toBe(true);
    expect(screen.queryByLabelText('Unread')).toBeNull();
  });

  it('shows an empty state, and a short message when loading fails', async () => {
    serve(() => json({ data: [], unread: 0 }));
    show(<NotificationCentre isOpen onClose={() => {}} />);
    await screen.findByText('You have no notifications.');
    cleanup();
    vi.restoreAllMocks();
    serve(() => json({ detail: 'Notifications are unavailable' }, 503));
    show(<NotificationCentre isOpen onClose={() => {}} />);
    expect((await screen.findByRole('alert')).textContent).toBe('Notifications are unavailable');
  });
});
