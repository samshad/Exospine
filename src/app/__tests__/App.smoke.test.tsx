import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ONBOARDED, renderApp } from './helpers/render-app';

describe('app shell smoke test', () => {
  it('opens on Overview and lists the five visible Workspaces in order', async () => {
    renderApp({ path: '/', seed: ONBOARDED });

    expect(await screen.findByRole('heading', { name: 'Your Money Overview' })).toBeInTheDocument();

    const nav = screen.getByRole('navigation', { name: 'Workspaces' });
    const labels = Array.from(nav.querySelectorAll('a')).map((link) => link.textContent);
    expect(labels).toEqual(['Overview', 'Entries', 'Accounts', 'Plan', 'Reports']);
    expect(screen.getByRole('link', { name: 'Overview' })).toHaveAttribute('aria-current', 'page');
  });

  it('shows a not-found page for unknown addresses', async () => {
    renderApp({ path: '/no-such-page', seed: ONBOARDED });

    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
  });
});
