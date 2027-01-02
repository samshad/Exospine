import { VERSION_AND_BUILD } from '@/shared/lib/app-version';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ONBOARDED, renderApp } from './helpers/render-app';

vi.mock('../pages/OverviewPage', () => ({
  OverviewPage: () => {
    throw new Error('Overview blew up');
  },
}));

describe('page error', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('keeps the top bar and shows the page error with version, Technical details, Reload and Copy details', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    renderApp({ path: '/overview', seed: ONBOARDED });

    expect(
      await screen.findByRole('heading', { name: 'Something went wrong on this page.' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Your saved data is safe.')).toBeInTheDocument();
    expect(
      screen.getByText(`Exospine ${VERSION_AND_BUILD}`, { selector: 'p' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Technical details')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Copy details' })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Entries' }).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Reload' }).parentElement).toHaveClass(
      'flex',
      'flex-wrap',
    );
  });

  it('Copy details copies version, time, address, browser and the error, then toasts Copied details', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const user = userEvent.setup();
    window.history.replaceState(null, '', '/overview?x=1');
    renderApp({ path: '/overview', seed: ONBOARDED });

    await user.click(await screen.findByRole('button', { name: 'Copy details' }));
    window.history.replaceState(null, '', '/');

    expect(await screen.findByText('Copied details')).toBeInTheDocument();
    const text = await navigator.clipboard.readText();
    expect(text.split('\n')[0]).toBe(`Exospine ${VERSION_AND_BUILD}`);
    expect(text).toMatch(/\nTime: \d{4}-\d{2}-\d{2}T/);
    expect(text).toContain('\nPage: /overview?x=1');
    expect(text).toContain('\nBrowser: ');
    expect(text).toMatch(/\nError: .*Overview blew up/);
  });

  it("toasts Couldn't copy. Try again. when the clipboard refuses", async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'));
    renderApp({ path: '/overview', seed: ONBOARDED });

    await user.click(await screen.findByRole('button', { name: 'Copy details' }));

    await waitFor(() => {
      expect(screen.getByText("Couldn't copy. Try again.")).toBeInTheDocument();
    });
    expect(screen.queryByText('Copied details')).not.toBeInTheDocument();
  });

  it('sends nothing over the network', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    renderApp({ path: '/overview', seed: ONBOARDED });
    await screen.findByRole('heading', { name: 'Something went wrong on this page.' });

    expect(fetchSpy).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
