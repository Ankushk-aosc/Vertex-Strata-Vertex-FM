import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from './App';

describe('App shell', () => {
  it('shows API status when the health check succeeds', async () => {
    const fetchHealth = () =>
      Promise.resolve({ status: 'ok' as const, service: 'vertex-api', version: '0.0.0', time: new Date().toISOString() });
    render(<App fetchHealth={fetchHealth} />);
    expect(await screen.findByText(/ok \(vertex-api 0\.0\.0\)/)).toBeTruthy();
  });

  it('shows the API as unreachable when the health check fails', async () => {
    const fetchHealth = () => Promise.reject(new Error('HTTP 502'));
    render(<App fetchHealth={fetchHealth} />);
    expect(await screen.findByText(/unreachable — HTTP 502/)).toBeTruthy();
  });
});
