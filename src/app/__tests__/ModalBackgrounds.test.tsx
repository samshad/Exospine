import type { Statement } from '@/db';
import { accountStatement, testAccount } from '@/db/testing';
import type { AccountId } from '@/domain';
import { act, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ONBOARDED, renderApp } from './helpers/render-app';

const ALPHA: Statement = accountStatement(
  testAccount({ id: 'a' as AccountId, name: 'Alpha', sortOrder: 1 }),
);

type Page =
  | 'accounts list'
  | 'account details'
  | 'manage accounts'
  | 'entries'
  | 'Calendar'
  | 'Scheduled'
  | 'Subscriptions';

/** The open dialog hides what is behind it from the a11y tree, so queries pass hidden. What is behind the dialog tells which background page was rendered. */
async function expectPage(page: Page) {
  switch (page) {
    case 'accounts list':
      expect(
        await screen.findByRole('link', { name: 'Manage & Reorder', hidden: true }),
      ).toBeInTheDocument();
      break;
    case 'account details':
      expect(
        await screen.findByRole('heading', { level: 1, name: 'Alpha', hidden: true }),
      ).toBeInTheDocument();
      break;
    case 'manage accounts':
      expect(
        await screen.findByRole('heading', { name: 'Manage accounts', hidden: true }),
      ).toBeInTheDocument();
      break;
    case 'entries':
      expect(
        await screen.findByRole('heading', { level: 1, name: 'Entries', hidden: true }),
      ).toBeInTheDocument();
      break;
    default:
      expect(
        await screen.findByRole('heading', { level: 1, name: page, hidden: true }),
      ).toBeInTheDocument();
      expect(screen.queryByRole('heading', { level: 1, name: 'Entries', hidden: true })).toBeNull();
  }
}

async function openModal(modalPath: string, background?: string) {
  const { router } = renderApp({ path: '/entries', seed: [...ONBOARDED, ALPHA] });
  await screen.findByRole('heading', { level: 1, name: 'Entries', hidden: true });
  await act(async () => {
    await router.navigate(modalPath, background === undefined ? {} : { state: { background } });
  });
}

describe('modal routes show their background page', () => {
  const cases: readonly { modal: string; background: string | undefined; page: Page }[] = [
    { modal: '/accounts/new', background: '/accounts', page: 'accounts list' },
    { modal: '/accounts/new', background: undefined, page: 'accounts list' },
    { modal: '/accounts/a/edit', background: '/accounts', page: 'accounts list' },
    { modal: '/accounts/a/edit', background: '/accounts?scope=all', page: 'accounts list' },
    { modal: '/accounts/a/edit', background: '/accounts/a', page: 'account details' },
    { modal: '/accounts/a/edit', background: '/accounts/manage', page: 'manage accounts' },
    { modal: '/accounts/new', background: '/accounts/manage', page: 'manage accounts' },
    { modal: '/entries/new', background: '/entries', page: 'entries' },
    { modal: '/entries/new', background: undefined, page: 'entries' },
    { modal: '/entries/e1', background: '/entries', page: 'entries' },
    { modal: '/accounts/new', background: '/nowhere', page: 'entries' },
    { modal: '/entries/new', background: '/entries/calendar', page: 'Calendar' },
    { modal: '/entries/new', background: '/entries/scheduled', page: 'Scheduled' },
    { modal: '/entries/new', background: '/entries/subscriptions', page: 'Subscriptions' },
  ];
  it.each(cases)('$modal over $background shows $page', async ({ modal, background, page }) => {
    await openModal(modal, background);
    await expectPage(page);
  });
});
