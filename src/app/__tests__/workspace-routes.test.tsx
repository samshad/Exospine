// Every visible Workspace has a page of its own, so its address never shows Not found (#697).
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { VISIBLE_WORKSPACES } from '../router/workspaces';
import { ONBOARDED, renderApp } from './helpers/render-app';

/** Each page's own heading. A Workspace without one here fails its case. */
const PAGE_HEADINGS: Record<string, string> = {
  overview: 'Your Money Overview',
  entries: 'Entries',
  accounts: 'Accounts',
  plan: 'Plan',
  reports: 'Reports',
};

const notFound = () => screen.queryByRole('heading', { name: 'Page not found' });

describe('Workspace routes', () => {
  it('lists exactly the five visible Workspaces', () => {
    expect(VISIBLE_WORKSPACES.map((workspace) => workspace.id)).toEqual([
      'overview',
      'entries',
      'accounts',
      'plan',
      'reports',
    ]);
  });

  it.each(VISIBLE_WORKSPACES)('opens the $id page at $path', async ({ id, path }) => {
    const heading = PAGE_HEADINGS[id];
    if (heading === undefined) throw new Error(`no page heading for the Workspace ${id}`);
    renderApp({ path, seed: ONBOARDED });

    expect(await screen.findByRole('heading', { name: heading })).toBeInTheDocument();
    expect(notFound()).not.toBeInTheDocument();
  });

  it('shows Not found for a path no page answers', async () => {
    renderApp({ path: '/made-up-workspace', seed: ONBOARDED });

    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
  });
});
