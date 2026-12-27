/** The Account editor says so when a new currency could not be kept (#700). */
import { createEntryStatement } from '@/db/repositories/entries-repository';
import { accountStatement, testAccount, testEntry } from '@/db/testing';
import type { AccountId, CurrencyCode } from '@/domain';
import { SAVED_TEXT } from '@/shared/lib/common-texts';
import { act, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { openKeptApp } from './helpers/kept-app';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-26T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

const ID = 'a1' as AccountId;
const CAD = 'CAD' as CurrencyCode;
const USE = createEntryStatement(testEntry({ accountId: ID, currency: CAD }));
const LOCKED = "Currency can't change once the account is used. Close it and add a new one.";
const UNCHECKED = "Couldn't check if this was saved. Look at this account before you do it again.";

/** The editor of an unused CAD Account, with USD picked. */
async function openToUsd() {
  const app = await openKeptApp(`/accounts/${ID}/edit`, [
    accountStatement(testAccount({ id: ID, name: 'Cash jar', currency: CAD })),
  ]);
  const dialog = within(await screen.findByRole('dialog', { name: 'Edit account' }));
  await app.user.click(await dialog.findByRole('radio', { name: /^USD/ }));
  const save = async () => {
    await app.user.click(dialog.getByRole('button', { name: 'Save' }));
    await app.settle();
  };
  return { ...app, save };
}

it('says at the press that the currency stayed', async () => {
  const app = await openToUsd();
  app.changeBefore(USE);
  await app.save();
  expect(await screen.findByText(LOCKED)).toBeVisible();
  expect(screen.queryByRole('dialog', { name: 'Edit account' })).not.toBeInTheDocument();
});

it('says it later when the change was kept and money landed first', async () => {
  const app = await openToUsd();
  app.refuse();
  await app.save();
  expect(screen.queryByText(SAVED_TEXT)).not.toBeInTheDocument();
  await app.meanwhile([USE]);
  await app.mend();
  // One toast. The open editor shows the same reason under the currency field.
  const toasts = await screen.findAllByText(SAVED_TEXT);
  expect(toasts).toHaveLength(1);
  expect(toasts[0]?.parentElement).toHaveTextContent(LOCKED);
  // The editor closes once the save has landed, and the row keeps the stored currency.
  expect(screen.queryByRole('dialog', { name: 'Edit account' })).not.toBeInTheDocument();
  expect(await app.query(`SELECT name, currency FROM accounts WHERE id = '${ID}'`)).toEqual([
    { name: 'Cash jar', currency: CAD },
  ]);
});

it('stays open and asks to look when the check after the save fails', async () => {
  const app = await openToUsd();
  app.failNext(3, 'FROM accounts ORDER BY');
  await app.save();
  // The check is tried three times, in about 2 s.
  await act(() => new Promise<void>((done) => setTimeout(done, 2000)));
  expect(await screen.findByText(UNCHECKED)).toBeVisible();
  expect(screen.getByRole('dialog', { name: 'Edit account' })).toBeInTheDocument();
});
