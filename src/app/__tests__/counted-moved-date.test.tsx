/** #745: the editor moves the date of a count, then the strip's "Keep balance". */
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { closed, setDate } from './helpers/schedule-app';
import { account, fakeToday, keepButton, openCountedApp, row, words } from './helpers/counted-app';

beforeEach(fakeToday);
afterEach(() => {
  vi.useRealTimers();
});

/** Counted at $1,000.00 on 25 December, with $50.00 spent on the 23rd. */
const SEED = [
  account('chq', 'Chequing'),
  ...row('chq-pay', 'chq', 110000, '2026-12-10'),
  ...row('chq-spent', 'chq', -5000, '2026-12-23'),
  ...row('chq-fix', 'chq', -5000, '2026-12-25', true),
];

it('the count moved to the 20th: the strip, "Keep balance" and the Account page', async () => {
  const app = await openCountedApp('/entries', SEED);
  await app.user.click(await screen.findByRole('button', { name: /chq-fix/ }));
  const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
  setDate(dialog, '2026-12-20');
  await app.user.click(within(dialog).getByRole('button', { name: 'Save' }));
  await closed('Edit entry');
  await app.strip(words('Chequing', '$1,000.00 CAD', '$1,050.00 CAD', 'Dec 20, 2026'));

  await app.user.click(keepButton());
  expect(await screen.findByText('Balance corrected — $950.00 CAD')).toBeInTheDocument();
  await app.noStrip();
  expect(await app.written()).toEqual([
    { account_id: 'chq', amount: 5000, direction: 'outflow', occurred_on: '2026-12-20' },
  ]);
  await app.go('/accounts/chq');
  expect(await screen.findByText('$950.00 CAD', { selector: 'span.text-4xl' })).toBeVisible();
});
