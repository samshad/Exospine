import { type StartupResult } from '@/db';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AppProviders } from '../providers/AppProviders';
import { BootGate } from '../providers/BootGate';
import { routes } from '../router/routes';
import { memoryStart, ONBOARDING_DONE, renderApp } from './helpers/render-app';

const TITLE = 'Choose your Main Currency';

const languages = (list: string[]) =>
  vi.spyOn(window.navigator, 'languages', 'get').mockReturnValue(list);

afterEach(() => {
  vi.restoreAllMocks();
});

const readRows = async (start: () => Promise<StartupResult>, sql: string) => {
  const result = await start();
  if (result.kind !== 'ready') throw new Error('database not ready');
  return result.database.client.query(sql);
};

describe('the Main Currency gate', () => {
  it.each(['/', '/entries', '/no-such-page'])('shows the gate with no bars at %s', async (path) => {
    renderApp({ path, seed: ONBOARDING_DONE });

    expect(await screen.findByRole('heading', { name: TITLE })).toBeInTheDocument();
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    expect(screen.queryByRole('banner')).not.toBeInTheDocument();
  });

  it('explains totals, no conversion, changing later, and the Cash Account', async () => {
    renderApp({ seed: ONBOARDING_DONE });

    await screen.findByRole('heading', { name: TITLE });
    const text = document.body.textContent;
    expect(text).toContain(
      'Your Overview shows this currency first. Nothing is converted: Accounts and entries keep their own currencies. Your first Account starts in it too, and you can change it later in Settings.',
    );
    expect(text).toMatch(/start with a .Cash. Account that you can rename/);
  });

  it('preselects the device currency when the locale has a region', async () => {
    languages(['en-CA']);
    renderApp({ seed: ONBOARDING_DONE });

    await screen.findByRole('heading', { name: TITLE });
    expect(screen.getByRole('radio', { name: /CAD/ })).toBeChecked();
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeEnabled();
  });

  it('lists the device currency first, selected, then the rest A to Z', async () => {
    languages(['en-CA']);
    renderApp({ seed: ONBOARDING_DONE });

    await screen.findByRole('heading', { name: TITLE });
    const radios = screen.getAllByRole('radio');
    expect(radios[0]).toBeChecked();
    expect(radios[0]).toHaveAccessibleName(/^CAD/);
    expect(radios[1]).toHaveAccessibleName(/^AED/);
    expect(screen.getAllByRole('radio', { name: /^CAD/ })).toHaveLength(1);
  });

  it('can be chosen with the keyboard: one Tab stop, arrow keys move the choice', async () => {
    languages(['en-CA']);
    renderApp({ seed: ONBOARDING_DONE });

    await screen.findByRole('heading', { name: TITLE });
    await userEvent.tab();
    expect(screen.getByRole('searchbox', { name: 'Search currencies' })).toHaveFocus();
    await userEvent.tab();
    expect(screen.getByRole('radio', { name: /^CAD/ })).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}');
    expect(screen.getByRole('radio', { name: /^AED/ })).toBeChecked();
    await userEvent.tab();
    expect(screen.getByRole('button', { name: 'Confirm' })).toHaveFocus();
  });

  it('leaves the field empty and Confirm disabled when the locale has no region', async () => {
    languages(['en']);
    renderApp({ seed: ONBOARDING_DONE });

    await screen.findByRole('heading', { name: TITLE });
    expect(screen.queryAllByRole('radio', { checked: true })).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeDisabled();
  });

  it.each(['BDT', 'taka'])('finds Bangladeshi taka by searching "%s"', async (text) => {
    languages(['en']);
    renderApp({ seed: ONBOARDING_DONE });

    await screen.findByRole('heading', { name: TITLE });
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search currencies' }), text);
    expect(screen.getByRole('radio', { name: /BDT/ })).toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: /CAD/ })).not.toBeInTheDocument();
  });

  it('offers only ISO currencies, with no Custom Currency form', async () => {
    renderApp({ seed: ONBOARDING_DONE });

    await screen.findByRole('heading', { name: TITLE });
    expect(screen.queryByText(/custom/i)).not.toBeInTheDocument();
    expect(screen.getAllByRole('radio').length).toBeGreaterThan(100);
  });

  it('writes nothing before Confirm, and shows the gate again after a reload', async () => {
    languages(['en-CA']);
    const start = memoryStart(ONBOARDING_DONE);
    let opened: StartupResult | undefined;
    const shared = async () => (opened ??= await start());
    const mount = () =>
      render(
        <AppProviders>
          <BootGate start={shared}>
            <RouterProvider router={createMemoryRouter(routes, { initialEntries: ['/'] })} />
          </BootGate>
        </AppProviders>,
      );

    const first = mount();
    await screen.findByRole('heading', { name: TITLE });
    await userEvent.click(screen.getByRole('radio', { name: /USD/ }));
    expect(await readRows(shared, 'SELECT key FROM synced_settings')).toEqual([]);
    expect(await readRows(shared, 'SELECT id FROM accounts')).toEqual([]);
    first.unmount();

    mount();
    expect(await screen.findByRole('heading', { name: TITLE })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Welcome to Exospine' })).not.toBeInTheDocument();
  });

  it('Confirm saves the currency and the Cash Account, lands on Overview, and reloads there', async () => {
    languages(['en-CA']);
    let opened: StartupResult | undefined;
    const shared = async () => (opened ??= await memoryStart(ONBOARDING_DONE)());
    const mount = () =>
      render(
        <AppProviders>
          <BootGate start={shared}>
            <RouterProvider router={createMemoryRouter(routes, { initialEntries: ['/'] })} />
          </BootGate>
        </AppProviders>,
      );

    const first = mount();
    await userEvent.click(await screen.findByRole('button', { name: 'Confirm' }));
    expect(await screen.findByRole('heading', { name: 'Your Money Overview' })).toBeInTheDocument();
    expect(await readRows(shared, 'SELECT key, value FROM synced_settings')).toEqual([
      { key: 'mainCurrency', value: 'CAD' },
    ]);
    expect(await readRows(shared, 'SELECT id, name, currency, is_default FROM accounts')).toEqual([
      { id: 'default', name: 'Cash', currency: 'CAD', is_default: 1 },
    ]);
    first.unmount();

    mount();
    expect(await screen.findByRole('heading', { name: 'Your Money Overview' })).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: TITLE })).not.toBeInTheDocument();
    });
  });
});
