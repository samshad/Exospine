import { type StartupResult } from '@/db';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { memoryStart, ONBOARDED, ONBOARDING_DONE, renderApp } from './helpers/render-app';

/** A started database whose reads of `table` fail, as a broken disk would. */
function failingRead(table: string, seed: Parameters<typeof memoryStart>[0]) {
  return async (): Promise<StartupResult> => {
    const result = await memoryStart(seed)();
    if (result.kind !== 'ready') return result;
    const { client } = result.database;
    return {
      kind: 'ready',
      database: {
        ...result.database,
        client: {
          ...client,
          query: (sql, params) =>
            sql.includes(table)
              ? Promise.reject(new Error(`disk I/O error on ${table}`))
              : client.query(sql, params),
        },
      },
    };
  };
}

describe('the first-run gate', () => {
  it('shows the Storage Failure page, not the shell, when the Main Currency read fails', async () => {
    renderApp({ path: '/overview', start: failingRead('synced_settings', ONBOARDING_DONE) });

    expect(
      await screen.findByRole('heading', { name: "Exospine can't open its storage" }),
    ).toBeInTheDocument();
    expect(screen.getByText('disk I/O error on synced_settings')).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Workspaces' })).not.toBeInTheDocument();
  });

  it('shows the Storage Failure page when the onboarding read fails', async () => {
    renderApp({ path: '/overview', start: failingRead('device_preferences', ONBOARDED) });

    expect(
      await screen.findByRole('heading', { name: "Exospine can't open its storage" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Workspaces' })).not.toBeInTheDocument();
  });

  it('keeps the address at "/" while Onboarding shows', async () => {
    const { router } = renderApp({ path: '/' });

    expect(await screen.findByRole('heading', { name: 'Welcome to Exospine' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
  });

  it('lands "/" on Overview once first run is done', async () => {
    const { router } = renderApp({ path: '/', seed: ONBOARDED });

    expect(await screen.findByRole('heading', { name: 'Your Money Overview' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/overview');
    await userEvent.click(screen.getByRole('link', { name: 'Entries' }));
    expect(router.state.location.pathname).toBe('/entries');
  });
});
