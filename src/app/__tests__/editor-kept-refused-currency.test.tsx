/** A waiting edit that changes the currency of a Goal says why it was refused for good (#700). */
import { accountStatement, testAccount } from '@/db/testing';
import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import type { AccountId, CurrencyCode } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { KEPT_LINE, openKeptApp } from './helpers/kept-app';
import { startClock } from './helpers/schedule-app';

const WHY = 'Not saved: Mine. Its account no longer exists. Please check it and try again.';

let opened: Awaited<ReturnType<typeof openKeptApp>> | undefined;
beforeEach(startClock);
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

const inside = () => within(screen.getByRole('dialog', { name: 'Edit goal' }));
const line = () => inside().getByRole('status');

it('says why in the form that is still open', async () => {
  const app = await openKeptApp('/plan/goals', [
    accountStatement(testAccount({ id: 'acc-eur' as AccountId, currency: 'EUR' as CurrencyCode })),
    goalStatement(testGoal()),
  ]);
  opened = app;
  await screen.findByRole('link', { name: 'Holiday' });
  await app.go('/plan/goals/goal-1/edit');
  await screen.findByRole('dialog', { name: 'Edit goal' });
  await app.user.click(await inside().findByRole('radio', { name: /^EUR/ }));
  app.refuse();
  await app.user.click(inside().getByRole('button', { name: 'Save' }));
  await app.settle();
  expect(line()).toHaveTextContent(KEPT_LINE);

  app.refuseForGood(() => 'Mine');
  await app.retry();
  expect(app.unsaved()).toBe(0);
  const banner = within(screen.getByRole('group', { name: 'Changes not saved', hidden: true }));
  expect(await banner.findByText(WHY)).toBeInTheDocument();
  await waitFor(() => {
    expect(line()).toHaveTextContent(WHY);
  });
});
