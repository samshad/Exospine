import { entrySeed } from '@/db/testing';
import { testEntry } from '@/db/testing/entry-fixture';
import type { EntryId } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { ONBOARDED, renderApp } from './helpers/render-app';

// jsdom has no layout, so these check only what is asked for. Real places: `e2e/tab-scroll.spec.ts`.

const tab = (name: string) =>
  within(screen.getByRole('navigation', { name: 'Workspaces' })).getByRole('link', { name });

async function open(path: string, name: string) {
  const seed = [...ONBOARDED, ...entrySeed([testEntry({ id: 'e-1' as EntryId, title: 'Milk' })])];
  renderApp({ path, seed });
  await screen.findByRole('navigation', { name: 'Workspaces' });
  await screen.findAllByRole('heading', { level: 1 });
  expect(tab(name)).toHaveAttribute('aria-current', 'page');
  // Before its rows are there, Entries has nothing to scroll in a real browser; jsdom would let us.
  if (path === '/entries') await screen.findByRole('button', { name: /Milk/ });
  return userEvent.setup();
}

describe('a tap on the tab of the Workspace that is shown', () => {
  it.each([
    ['/overview', 'Overview'],
    ['/entries', 'Entries'],
    ['/accounts', 'Accounts'],
    ['/plan', 'Plan'],
    ['/reports', 'Reports'],
  ])('moves the page of %s to the top', async (path, name) => {
    const user = await open(path, name);
    document.documentElement.scrollTop = 500;

    await user.click(tab(name));

    await waitFor(() => {
      expect(document.documentElement.scrollTop).toBe(0);
    });
  });

  it('on Entries moves the list inside to the top too', async () => {
    const user = await open('/entries', 'Entries');
    const list = document.querySelector('main div.overflow-auto');
    if (list === null) throw new Error('no list');
    list.scrollTop = 300;

    await user.click(tab('Entries'));

    await waitFor(() => {
      expect(list.scrollTop).toBe(0);
    });
  });
});

describe('a tap on the tab of another Workspace', () => {
  it.each([
    ['Overview', '/plan', 'Plan'],
    ['Entries', '/overview', 'Overview'],
    ['Accounts', '/entries', 'Entries'],
    ['Plan', '/accounts', 'Accounts'],
    ['Reports', '/overview', 'Overview'],
  ])('opens %s at the top, from a scrolled %s', async (to, path, from) => {
    const user = await open(path, from);
    document.documentElement.scrollTop = 500;

    await user.click(tab(to));

    await screen.findByRole('heading', { level: 1, name: new RegExp(`${to}$`) });
    expect(tab(to)).toHaveAttribute('aria-current', 'page');
    await waitFor(() => {
      expect(document.documentElement.scrollTop).toBe(0);
    });
  });
});

describe('Reports, after a tap on its tab', () => {
  it('leaves the page where the person scrolled it when they step a month', async () => {
    const user = await open('/reports', 'Reports');
    await screen.findByRole('button', { name: 'Previous month' });
    document.documentElement.scrollTop = 500;
    await user.click(tab('Reports'));
    await waitFor(() => {
      expect(document.documentElement.scrollTop).toBe(0);
    });
    const shown = screen.getByRole('tabpanel').textContent;
    document.documentElement.scrollTop = 200;

    await user.click(screen.getByRole('button', { name: 'Previous month' }));

    await waitFor(() => {
      expect(screen.getByRole('tabpanel').textContent).not.toBe(shown);
    });
    expect(document.documentElement.scrollTop).toBe(200);
  });
});
