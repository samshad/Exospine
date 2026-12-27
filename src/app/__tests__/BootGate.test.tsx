import { type StartupResult, useDevicePreference, useSetDevicePreference } from '@/db';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { AppProviders } from '../providers/AppProviders';
import { BootGate } from '../providers/BootGate';
import { memoryStart, renderApp } from './helpers/render-app';

function failing(reason: string): () => Promise<StartupResult> {
  return () => Promise.resolve({ kind: 'storage-failure', reason });
}

describe('storage failure page', () => {
  it('replaces the app with the title, three tips, the raw reason and Reload', async () => {
    renderApp({ start: failing('SQLITE_CANTOPEN: no handle') });

    expect(
      await screen.findByRole('heading', { name: "Exospine can't open its storage" }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    expect(screen.getByText(/normal window/)).toBeInTheDocument();
    expect(screen.getByText(/Free some space/)).toBeInTheDocument();
    expect(screen.getByText(/another browser/)).toBeInTheDocument();
    expect(screen.getByText('SQLITE_CANTOPEN: no handle')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Workspaces' })).not.toBeInTheDocument();
  });

  it('keeps the raw reason inside an expandable section', async () => {
    renderApp({ start: failing('raw reason') });

    const summary = await screen.findByText('Technical details');
    expect(summary.closest('details')).not.toHaveAttribute('open');
    await userEvent.click(summary);
    expect(summary.closest('details')).toHaveAttribute('open');
  });
});

describe('database provider and the round-trip hook', () => {
  function Probe() {
    const preference = useDevicePreference('onboardingDone');
    const set = useSetDevicePreference();
    return (
      <div>
        <p>value: {preference.data === undefined ? 'loading' : String(preference.data)}</p>
        <button
          type="button"
          onClick={() => {
            set.mutate({ key: 'onboardingDone', value: '1' });
          }}
        >
          Save
        </button>
      </div>
    );
  }

  it('writes a device preference and reads it back through the memory database', async () => {
    render(
      <AppProviders>
        <BootGate start={memoryStart()}>
          <Probe />
        </BootGate>
      </AppProviders>,
    );

    expect(await screen.findByText('value: null')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(screen.getByText('value: 1')).toBeInTheDocument();
    });
  });
});
