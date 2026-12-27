/** The Correct balance dialog over an Account of $80.00 CAD, in an app whose storage a test can break. */
import type { Statement } from '@/db';
import {
  accountStatement,
  bookSeed,
  entrySeed,
  testAccount,
  testBook,
  testEntry,
} from '@/db/testing';
import type {
  Account,
  AccountId,
  BookId,
  CategoryId,
  CivilDate,
  EntryId,
  MinorUnits,
} from '@/domain';
import { act, screen, within } from '@testing-library/react';
import { vi } from 'vitest';

import { openKeptApp } from './kept-app';

export const NAME = 'Correct balance';
export const SAVE = 'Correct balance';
/** Found in the read that checks what became of a correction, and nowhere else. */
export const CORRECTION_CHECK = 'AS landed';

export const chequing = (overrides: Partial<Account> = {}) =>
  accountStatement(testAccount({ id: 'chq' as AccountId, name: 'Chequing', ...overrides }));

export const entryIn = (id: string, amount: number, date: string): Statement[] =>
  entrySeed([
    testEntry({
      id: id as EntryId,
      accountId: 'chq' as AccountId,
      amount: amount as MinorUnits,
      occurredOn: date as CivilDate,
      direction: 'inflow',
      categoryId: 'cat-groceries' as CategoryId,
    }),
  ]);

export const studio = bookSeed([testBook({ id: 'studio' as BookId, name: 'Studio' })]);
export const inStudio = chequing({ defaultBookId: 'studio' as BookId });
export const ARCHIVE_STUDIO: Statement = {
  sql: "UPDATE books SET is_archived = 1 WHERE id = 'studio'",
};
export const EIGHTY = [chequing(), ...entryIn('in', 8000, '2026-12-01')];

/** Moves the clock and lets everything that waits on it finish. */
export const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
/** The three tries of a check: at once, after 0.5 s and after 1 s more. */
export const threeTries = () => wait(1500);

export async function openCorrectBalance(seed: readonly Statement[] = EIGHTY) {
  const app = await openKeptApp('/accounts/chq', seed);
  const { user } = app;
  const dialog = () => within(screen.getByRole('dialog', { name: NAME }));
  const open = async () => {
    await user.click(await screen.findByRole('button', { name: NAME }));
    await screen.findByRole('dialog', { name: NAME });
    await dialog().findByText('Balance now');
    await app.settle();
  };
  const counted = () => dialog().getByLabelText<HTMLInputElement>('Counted balance');
  const button = () => dialog().getByRole('button', { name: SAVE });
  const type = async (text: string) => {
    await user.clear(counted());
    await user.type(counted(), text);
  };
  await open();
  return {
    ...app,
    dialog,
    open,
    counted,
    button,
    type,
    correct: async (text: string) => {
      await type(text);
      await user.click(button());
      await app.settle();
    },
    close: async () => {
      await user.click(dialog().getByRole('button', { name: 'Cancel' }));
      await app.settle();
    },
    corrections: () =>
      app.query<{
        id: string;
        amount: number;
        direction: string;
        book_id: string;
        currency: string;
      }>(
        "SELECT id, amount, direction, book_id, currency FROM entries WHERE kind = 'balance-correction' ORDER BY rowid",
      ),
  };
}
