import { accountStatement, entrySeed, testAccount, testEntry } from '@/db/testing';
import type { AccountId, EntryId } from '@/domain';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { ACCOUNT_GONE, deleteAccountElsewhere } from './helpers/deleted-account';
import { installmentLoanSeed } from './helpers/installment-seed';
import { openSchedule } from './helpers/schedule-app';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
  window.sessionStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
});

const chq = 'chq' as AccountId;

it('Undo of a paid Installment says why it could not, when its Account is gone', async () => {
  const app = openSchedule('/entries/scheduled', [
    accountStatement(testAccount({ id: chq, name: 'Chequing' })),
    ...installmentLoanSeed(),
    { sql: "UPDATE entries SET account_id = 'chq' WHERE id = 'i2'" },
  ]);
  const { user, rows } = app;
  const [payNow] = await screen.findAllByRole('button', { name: 'Pay now' });
  if (payNow === undefined) throw new Error('no Pay now');
  await user.click(payNow);
  expect(await screen.findByText('Payment recorded')).toBeVisible();
  const undo = screen.getByRole('button', { name: 'Undo' });
  const paid = await rows();
  expect(paid.filter((row) => row.status === 'scheduled')).toHaveLength(3);

  await deleteAccountElsewhere(app, 'chq');
  await user.click(undo);
  expect(await screen.findByText(ACCOUNT_GONE)).toBeVisible();
  expect(screen.getByText(/^Couldn't undo/)).toBeVisible();
  expect(await rows()).toEqual(paid);
});

it('Undo of a bulk move says why it could not, when the old Account is gone', async () => {
  const app = openSchedule('/entries', [
    accountStatement(testAccount({ id: chq, name: 'Chequing' })),
    ...entrySeed([testEntry({ id: 'a' as EntryId, title: 'Costco run', accountId: chq })]),
  ]);
  const { user, rows } = app;
  await user.click(await screen.findByRole('checkbox', { name: 'Select Costco run' }));
  await user.click(await screen.findByRole('button', { name: 'Account' }));
  const dialog = await screen.findByRole('dialog');
  await user.click(within(dialog).getByRole('combobox', { name: 'Account' }));
  await user.click(await screen.findByRole('option', { name: /Cash/ }));
  await user.click(within(dialog).getByRole('button', { name: 'Move' }));
  const undo = await screen.findByRole('button', { name: 'Undo' });
  const moved = await rows();

  await deleteAccountElsewhere(app, 'chq');
  await user.click(undo);
  expect(await screen.findByText(/^Couldn't undo\./)).toBeVisible();
  expect(screen.getByText(ACCOUNT_GONE)).toBeVisible();
  expect(await rows()).toEqual(moved);
});
