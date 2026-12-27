import { type StartupResult } from '@/db';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { describe, expect, it } from 'vitest';

import { AppProviders } from '../providers/AppProviders';
import { BootGate } from '../providers/BootGate';
import { routes } from '../router/routes';
import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';

describe('onboarding before it is done', () => {
  it.each(['/', '/entries', '/no-such-page'])(
    'shows Onboarding with no bars at %s',
    async (path) => {
      renderApp({ path });

      expect(
        await screen.findByRole('heading', { name: 'Welcome to Exospine' }),
      ).toBeInTheDocument();
      expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
      expect(screen.queryByRole('banner')).not.toBeInTheDocument();
    },
  );

  it('shows the icon, three value rows and a Get Started button', async () => {
    renderApp();

    await screen.findByRole('heading', { name: 'Welcome to Exospine' });
    expect(screen.getByRole('img', { name: 'Exospine' })).toBeInTheDocument();
    expect(screen.getAllByRole('listitem').map((row) => row.textContent)).toEqual([
      'Private by default: your Accounts and Entries stay on this device.',
      'Every currency, exact to the last unit: nothing is converted or rounded.',
      'Home and business in one place, kept apart by Books.',
    ]);
    expect(screen.getByRole('button', { name: 'Get Started' })).toBeInTheDocument();
  });

  it('promises only what exists', async () => {
    renderApp();

    await screen.findByRole('heading', { name: 'Welcome to Exospine' });
    const text = document.body.textContent;
    expect(text).not.toMatch(/import/i);
    expect(text).not.toMatch(/bank statement/i);
    expect(text).not.toMatch(/HST/);
  });

  it('can be used with the keyboard', async () => {
    renderApp();

    await screen.findByRole('heading', { name: 'Welcome to Exospine' });
    await userEvent.tab();
    expect(screen.getByRole('button', { name: 'Get Started' })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    expect(
      await screen.findByRole('heading', { name: 'Choose your Main Currency' }),
    ).toBeInTheDocument();
  });

  it('continues to the app at the address that was typed, and remembers it across a reload', async () => {
    let opened: StartupResult | undefined;
    const start = async () => {
      opened ??= await memoryStart()();
      return opened;
    };
    const mount = () => {
      const router = createMemoryRouter(routes, { initialEntries: ['/entries'] });
      return render(
        <AppProviders>
          <BootGate start={start}>
            <RouterProvider router={router} />
          </BootGate>
        </AppProviders>,
      );
    };

    const first = mount();
    await userEvent.click(await screen.findByRole('button', { name: 'Get Started' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Confirm' }));
    expect(await screen.findByRole('heading', { name: 'Entries' })).toBeInTheDocument();
    first.unmount();

    mount();
    expect(await screen.findByRole('heading', { name: 'Entries' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Welcome to Exospine' })).not.toBeInTheDocument();
  });
});

describe('the /onboarding address', () => {
  it('shows the page with a Done button once onboarding is finished, and Done goes back', async () => {
    renderApp({ path: '/onboarding', seed: ONBOARDED });

    expect(await screen.findByRole('heading', { name: 'Welcome to Exospine' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Get Started' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() => {
      expect(
        screen.queryByRole('heading', { name: 'Welcome to Exospine' }),
      ).not.toBeInTheDocument();
    });
    expect(await screen.findByRole('heading', { name: 'Your Money Overview' })).toBeInTheDocument();
  });
});
