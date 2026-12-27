/** The Book of a waiting Entry that a close moves to another Account (02 §4.2.4, #705). */
import { type Database, saveKeys, type Statement } from '@/db';
import {
  accountStatement,
  bookSeed,
  entrySeed,
  testAccount,
  testBook,
  testEntry,
  testTransfer,
} from '@/db/testing';
import {
  ALL_BOOKS_SCOPE,
  type AccountId,
  type BookId,
  type CivilDate,
  type Entry,
  type EntryId,
  HOME_BOOK_ID,
  type MinorUnits,
} from '@/domain';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';

const SHOP = 'shop' as BookId;
const SIDE = 'side' as BookId;
const THIRD = 'third' as BookId;
const SHOP_VISA = 'shop-visa' as AccountId;
const SIDE_VISA = 'side-visa' as AccountId;
const DUE = '2027-01-05' as CivilDate;

const waiting = (bookId: BookId): Entry =>
  testEntry({
    id: 'plan' as EntryId,
    accountId: SHOP_VISA,
    bookId,
    title: 'Plan',
    status: 'scheduled',
    scheduleKind: 'upcoming',
    dueOn: DUE,
    occurredOn: DUE,
    amount: 4000 as MinorUnits,
  });

beforeEach(() => {
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
  useBookScopeStore.getState().setScope(ALL_BOOKS_SCOPE);
});

/** Closes Shop Visa and moves its one waiting row to Side Visa, whose default Book is Side. */
async function closed(
  entries: readonly Entry[],
  shopVisaBook: BookId | null = SHOP,
  sideVisaBook: BookId | null = SIDE,
) {
  const base = memoryStart([
    ...ONBOARDED,
    ...bookSeed([
      testBook({ id: SHOP, name: 'Shop' }),
      testBook({ id: SIDE, name: 'Side', sortOrder: 2 }),
      testBook({ id: THIRD, name: 'Third', sortOrder: 3 }),
    ]),
    accountStatement(
      testAccount({ id: SHOP_VISA, name: 'Shop Visa', defaultBookId: shopVisaBook }),
    ),
    accountStatement(
      testAccount({ id: SIDE_VISA, name: 'Side Visa', defaultBookId: sideVisaBook }),
    ),
    ...entrySeed(entries),
  ]);
  const opened: Database[] = [];
  renderApp({
    path: `/accounts/${SHOP_VISA}`,
    start: async () => {
      const result = await base();
      if (result.kind === 'ready') opened.push(result.database);
      return result;
    },
  });
  const user = userEvent.setup();
  await screen.findByRole('heading', { name: 'Shop Visa' });
  await user.click(screen.getByRole('button', { name: 'Close' }));
  const dialog = await screen.findByRole('dialog', { name: 'Close "Shop Visa"?' });
  await user.click(within(dialog).getByRole('combobox'));
  await user.click(await screen.findByRole('option', { name: 'Move to Side Visa' }));
  await user.click(within(dialog).getByRole('button', { name: 'Close' }));
  const undo = await screen.findByRole('button', { name: 'Undo' });

  const [database] = opened;
  if (database === undefined) throw new Error('not started');
  return {
    /** Each Entry as [id, Account, Book]. */
    places: async () =>
      (
        await database.client.query<{ id: string; account_id: string; book_id: string }>(
          'SELECT id, account_id, book_id FROM entries ORDER BY id',
        )
      ).map((row) => [row.id, row.account_id, row.book_id]),
    behind: (statement: Statement) =>
      database.tracker.write(saveKeys.preference('behind'), [statement]),
    undo: async () => {
      await user.click(undo);
      await screen.findByRole('button', { name: 'Close' });
    },
  };
}

describe('a waiting Entry moved by a close', () => {
  it('follows the new Account when its Book was only the default of the old one', async () => {
    const { places } = await closed([waiting(SHOP)]);
    expect(await places()).toEqual([['plan', SIDE_VISA, SIDE]]);
    expect(
      screen.getByText('Closed Shop Visa. 1 upcoming entry is now in Side.'),
    ).toBeInTheDocument();
  });

  it('takes the Book chosen in the top bar when the new Account has no default', async () => {
    useBookScopeStore.getState().setScope({ kind: 'one', bookId: THIRD });
    const { places } = await closed([waiting(SHOP)], SHOP, null);
    expect(await places()).toEqual([['plan', SIDE_VISA, THIRD]]);
  });

  it('goes to Home with All Books when the new Account has no default', async () => {
    const { places } = await closed([waiting(SHOP)], SHOP, null);
    expect(await places()).toEqual([['plan', SIDE_VISA, HOME_BOOK_ID]]);
  });

  it('follows the new Account when the old one had no default Book', async () => {
    const { places } = await closed([waiting(HOME_BOOK_ID)], null);
    expect(await places()).toEqual([['plan', SIDE_VISA, SIDE]]);
  });

  it('keeps a Book picked by hand', async () => {
    const { places } = await closed([waiting(THIRD)]);
    expect(await places()).toEqual([['plan', SIDE_VISA, THIRD]]);
  });

  it('gets its old Book back by the Undo', async () => {
    const { places, undo } = await closed([waiting(SHOP)]);
    await undo();
    expect(await places()).toEqual([['plan', SHOP_VISA, SHOP]]);
  });

  it('keeps a Book picked after the close when that is undone', async () => {
    const { places, behind, undo } = await closed([waiting(SHOP)]);
    await behind({ sql: "UPDATE entries SET book_id = ? WHERE id = 'plan'", params: [THIRD] });
    await undo();
    expect(await places()).toEqual([['plan', SHOP_VISA, THIRD]]);
  });
});

it('moves the Book of the half on the closing Account only', async () => {
  const halves = testTransfer('t', SHOP_VISA, 'default' as AccountId, {
    status: 'scheduled',
    scheduleKind: 'upcoming',
    dueOn: DUE,
    occurredOn: DUE,
    bookId: SHOP,
  });
  const { places } = await closed(halves);
  expect(await places()).toEqual([
    ['t-in', 'default', SHOP],
    ['t-out', SIDE_VISA, SIDE],
  ]);
});

it('leaves the Book of an Installment to its Loan', async () => {
  const { places } = await closed([{ ...waiting(SHOP), kind: 'loan-payment', categoryId: null }]);
  expect(await places()).toEqual([['plan', SIDE_VISA, SHOP]]);
});
