/** The saved expense in its editor, for the tests of "Make it a tax payment" (#706). */
import type { Statement } from '@/db';
import { categorySeed, entrySeed, testCategory, testEntry } from '@/db/testing';
import type { BookId, CategoryId, CivilDate, Entry, EntryId, MinorUnits } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { expect } from 'vitest';

import { openKeptApp } from './kept-app';
import { ONBOARDED } from './render-app';
import { taxSeed } from './tax-entry-seed';
import { q3 } from './tax-filing-screen';
import { figure } from './tax-payment';

export const BUTTON = 'Make it a tax payment';
export const MADE = 'Changed to a tax payment';
export const CHANGED = "Couldn't change it to a tax payment. The entry changed since.";
export const FAILED = "Couldn't change it to a tax payment. Nothing was changed.";
export const UNDO_CHANGED = "Couldn't undo. It changed since.";

export const FOOD = 'food' as CategoryId;
export const SHOP = 'shop' as BookId;
export const HOME = 'home' as BookId;

export const expense = (over: Partial<Entry> = {}) =>
  testEntry({
    id: 'exp' as EntryId,
    title: 'Revenue office',
    categoryId: FOOD,
    accountId: 'biz' as Entry['accountId'],
    bookId: SHOP,
    amount: 12000 as MinorUnits,
    occurredOn: '2026-10-28' as CivilDate,
    ...over,
  });

export interface ConvertOptions {
  /** False: no filed Q3 2026 is seeded. */
  readonly filed?: boolean;
  readonly taxOff?: boolean;
  /** Seeded after Q3, so these may name it. */
  readonly seed?: readonly Statement[];
  readonly path?: string;
}

export async function openConvert(
  entry: Entry,
  { filed = true, taxOff = false, seed = [], path = '/entries/exp' }: ConvertOptions = {},
) {
  const all = taxSeed(
    ...categorySeed([testCategory({ id: FOOD, name: 'Food', kind: 'expense' })]),
    ...(filed ? [q3({ filedFigures: [figure(12000, 0)] })] : []),
    ...seed,
    ...entrySeed([entry]),
    ...(taxOff
      ? [
          {
            sql: "UPDATE synced_settings SET value = 'false' WHERE key = 'taxEnabled'",
            params: [],
          },
        ]
      : []),
  );
  const app = await openKeptApp(path, all.slice(ONBOARDED.length));
  if (path === '/entries/exp') await screen.findByRole('dialog');
  await app.settle();
  const press = async (name: string) => {
    await app.user.click(within(top()).getByRole('button', { name }));
    await app.settle();
  };
  const row = async () =>
    (
      await app.query<{
        kind: string;
        tax_filing_id: string | null;
        category_id: string | null;
        updated_at: number;
      }>("SELECT kind, tax_filing_id, category_id, updated_at FROM entries WHERE id = 'exp'", [])
    )[0];
  const kind = async () => (await row())?.kind;
  /** The button, then Save in its window. */
  const make = async () => {
    await press(BUTTON);
    await press('Save');
  };
  const undo = async () => {
    await app.user.click(screen.getByRole('button', { name: 'Undo' }));
    await app.settle();
  };
  return { ...app, press, row, kind, make, undo };
}

export type ConvertApp = Awaited<ReturnType<typeof openConvert>>;

/** The dialog on top: the window, when it is open, else the editor. */
export function top() {
  const last = screen.getAllByRole('dialog').at(-1);
  if (last === undefined) throw new Error('no dialog');
  return last;
}
export const button = () => within(top()).queryByRole('button', { name: BUTTON });
export const closed = () =>
  waitFor(() => {
    expect(screen.queryByRole('dialog')).toBeNull();
  });
