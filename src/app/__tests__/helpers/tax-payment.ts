/** The Tax page with a filed Q3 2026 to record payments on (#706). */
import type { Statement } from '@/db';
import { accountStatement, bookSeed, testAccount, testBook } from '@/db/testing';
import type { AccountId, BookId, CurrencyCode, FiledFigure, MinorUnits } from '@/domain';
import { screen, within } from '@testing-library/react';

import { openKeptApp } from './kept-app';
import { ONBOARDED } from './render-app';
import { taxSeed } from './tax-entry-seed';
import { PAGE, q3 } from './tax-filing-screen';

/** One currency of the figures kept with the filing, in minor units. */
export const figure = (collected: number, paid: number, currency = 'CAD'): FiledFigure => ({
  currency: currency as CurrencyCode,
  collected: collected as MinorUnits,
  paid: paid as MinorUnits,
  income: 0 as MinorUnits,
  expenses: 0 as MinorUnits,
});

export const account = (id: string, name: string, currency = 'CAD') =>
  accountStatement(
    testAccount({
      id: id as AccountId,
      name,
      currency: currency as CurrencyCode,
      sortOrder: 20,
    }),
  );

interface Options {
  readonly collected?: number;
  readonly paid?: number;
  /** In place of the one CAD figure of `collected` and `paid`; null: none were kept. */
  readonly figures?: readonly FiledFigure[] | null;
  /** Business Books "Studio" and "Side" beside "Shop", so the window asks for one. */
  readonly twoBooks?: boolean;
  readonly seed?: readonly Statement[];
  readonly path?: string;
}

export async function openTaxPage({
  collected = 0,
  paid = 0,
  figures = [figure(collected, paid)],
  twoBooks = false,
  seed = [],
  path = PAGE,
}: Options) {
  const books = twoBooks
    ? bookSeed([
        testBook({ id: 'studio' as BookId, name: 'Studio', sortOrder: 7 }),
        testBook({ id: 'side' as BookId, name: 'Side', sortOrder: 8 }),
      ])
    : [];
  const all = taxSeed(account('sav', 'Savings'), ...books, q3({ filedFigures: figures }), ...seed);
  // openKeptApp brings the onboarded rows itself.
  const app = await openKeptApp(path, all.slice(ONBOARDED.length));
  await screen.findByRole('region', { name: 'Tax Report' });
  await app.settle();
  const dialog = () => within(screen.getByRole('dialog'));
  const field = (label: string) => dialog().getByRole('combobox', { name: label });
  const change = async (sql: string, value: string) => {
    await app.meanwhile([{ sql, params: [value] }]);
  };
  return {
    ...app,
    holdWrites: app.hold,
    /** Chooses the option `name` in the window's field `label`. */
    pick: async (label: string, name: RegExp) => {
      await app.user.click(field(label));
      await app.user.click(await screen.findByRole('option', { name }));
    },
    /** The window's chosen Account is closed in another tab; the lists are not read again. */
    closeChosenAccount: () =>
      change(
        "UPDATE accounts SET is_closed = 1 WHERE ? LIKE name || '%'",
        field('Account').textContent,
      ),
    archiveChosenBook: () =>
      change('UPDATE books SET is_archived = 1 WHERE name = ?', field('Book').textContent),
  };
}

export type TaxPageApp = Awaited<ReturnType<typeof openTaxPage>>;

export const amountField = () =>
  within(screen.getByRole('dialog')).getByLabelText<HTMLInputElement>('Amount');

export async function pressRecord(app: TaxPageApp, name: 'Record payment' | 'Record refund') {
  await app.user.click(await screen.findByRole('button', { name: new RegExp(`^${name}`) }));
  await within(await screen.findByRole('dialog')).findByLabelText('Amount');
  await app.settle();
}

export async function pressSave(app: TaxPageApp) {
  await app.user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Save' }));
  await app.settle();
}

export const payments = (app: TaxPageApp) =>
  app.query<{ amount: number; direction: string; title: string }>(
    `SELECT amount, direction, title, currency, account_id, book_id, note FROM entries
     WHERE kind = 'tax-settlement' ORDER BY created_at, rowid`,
  );
