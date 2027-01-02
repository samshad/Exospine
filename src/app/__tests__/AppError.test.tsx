import { VERSION_AND_BUILD } from '@/shared/lib/app-version';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { RootErrorBoundary } from '../providers/RootErrorBoundary';
import { ONBOARDED, renderApp } from './helpers/render-app';

vi.mock('../layouts/AppShell', () => ({
  AppShell: () => {
    throw new Error('Shell blew up');
  },
}));

function Broken(): never {
  throw new Error('Outside the router');
}

describe('whole-app error', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows the whole-app error page instead of a blank page', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    renderApp({ path: '/overview', seed: ONBOARDED });

    expect(
      await screen.findByRole('heading', { name: 'Something went wrong.' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Your saved data is safe.')).toBeInTheDocument();
    expect(
      screen.getByText(`Exospine ${VERSION_AND_BUILD}`, { selector: 'p' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Copy details' })).toBeInTheDocument();
  });

  it('copies details that start with the version and build', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const user = userEvent.setup();
    renderApp({ path: '/overview', seed: ONBOARDED });

    await user.click(await screen.findByRole('button', { name: 'Copy details' }));

    const text = await navigator.clipboard.readText();
    expect(text.split('\n')[0]).toBe(`Exospine ${VERSION_AND_BUILD}`);
    expect(text).toMatch(/\nError: .*Shell blew up/);
  });

  it('catches a failure outside the router too', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(
      <RootErrorBoundary>
        <Broken />
      </RootErrorBoundary>,
    );

    expect(screen.getByRole('heading', { name: 'Something went wrong.' })).toBeInTheDocument();
    expect(screen.getByText(/Outside the router/)).toBeInTheDocument();
  });
});
