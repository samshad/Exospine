/** The payment window: an archived Book, a kept save and a filing unmarked meanwhile (#706). */
import { entrySeed, testEntry } from '@/db/testing';
import type { AccountId, BookId, CivilDate, EntryId, MinorUnits } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { KEPT_LINE } from './helpers/kept-app';
import { startClock } from './helpers/schedule-app';
import { PAGE, q3, refresh } from './helpers/tax-filing-screen';
import {
  amountField,
  figure,
  openTaxPage,
  payments,
  pressRecord,
  pressSave,
  type TaxPageApp,
} from './helpers/tax-payment';

let opened: TaxPageApp | undefined;
beforeEach(startClock);
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

const inDialog = () => within(screen.getByRole('dialog'));
const book = () => inDialog().queryByRole('combobox', { name: 'Book' });
const archive = (where: string) => ({ sql: `UPDATE books SET is_archived = 1 WHERE ${where}` });

async function open(options: Parameters<typeof openTaxPage>[0] = {}) {
  opened = await openTaxPage({ collected: 15000, paid: 3000, ...options });
  return opened;
}

describe('When no Book of the filing is open', () => {
  it('offers every other open Book, chooses none, and asks on Save', async () => {
    const app = await open({ seed: [archive("kind = 'business'")] });
    await pressRecord(app, 'Record payment');
    expect(book()).not.toBeNull();
    expect(book()).not.toHaveTextContent('Home');
    expect(screen.getAllByText('Choose a book')).toHaveLength(1);
    await pressSave(app);
    expect(screen.getAllByText('Choose a book')).toHaveLength(2);
    await app.pick('Book', /Home/);
    expect(book()).toHaveTextContent('Home');
    await pressSave(app);
    expect(await screen.findByText('Paid $120.00 CAD')).toBeInTheDocument();
    expect(await payments(app)).toMatchObject([{ amount: 12000, book_id: 'home' }]);
  });

  it('counts a payment in another Book in "Paid" and in none of that Book’s figures', async () => {
    const sale = testEntry({
      id: 'sale' as EntryId,
      accountId: 'sav' as AccountId,
      bookId: 'studio' as BookId,
      amount: 50000 as MinorUnits,
      occurredOn: '2026-08-01' as CivilDate,
    });
    const app = await open({
      seed: [
        { sql: "UPDATE tax_filings SET book_id = 'shop'" },
        archive("id = 'shop'"),
        ...entrySeed([sale]),
      ],
      twoBooks: true,
    });
    const studio = async () => {
      await app.go('/reports/tax?period=2026-Q3&book=studio');
      await app.settle();
      return screen.getByRole('region', { name: 'Tax Report' }).textContent;
    };
    const before = await studio();
    await app.go(PAGE);
    await pressRecord(app, 'Record payment');
    await app.pick('Book', /Studio/);
    await pressSave(app);
    expect(await screen.findByText('Paid $120.00 CAD')).toBeInTheDocument();
    expect(await payments(app)).toMatchObject([{ book_id: 'studio' }]);
    expect(await studio()).toBe(before);
  });

  it('keeps today’s choice while one Book of the filing is open', async () => {
    const app = await open({ twoBooks: true, seed: [archive("id IN ('shop', 'side')")] });
    await pressRecord(app, 'Record payment');
    expect(book()).toBeNull();
    await pressSave(app);
    expect(await payments(app)).toMatchObject([{ book_id: 'studio' }]);
  });
});

it('holds the keyboard focus in the window while its save waits', async () => {
  const app = await open();
  await pressRecord(app, 'Record payment');
  app.refuse();
  await pressSave(app);
  const line = await inDialog().findByText(KEPT_LINE);
  await waitFor(() => {
    expect(document.activeElement).toContainElement(line);
  });
  expect(screen.getByRole('dialog')).toContainElement(document.activeElement as HTMLElement);
});

it('gives the focus back to the amount when the waiting save is given up', async () => {
  const app = await open();
  await pressRecord(app, 'Record payment');
  app.refuse();
  await pressSave(app);
  await inDialog().findByText(KEPT_LINE);
  app.stop();
  await app.settle();
  await waitFor(() => {
    expect(amountField()).toHaveFocus();
  });
});

it('closes when its filing is unmarked while the save waits, and still stores the payment', async () => {
  const app = await open();
  await pressRecord(app, 'Record payment');
  app.refuse();
  await pressSave(app);
  await inDialog().findByText(KEPT_LINE);
  await app.meanwhile([{ sql: 'DELETE FROM tax_filings' }]);
  await refresh();
  await waitFor(() => {
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  await app.mend();
  await app.settle();
  expect(await payments(app)).toMatchObject([{ amount: 12000 }]);
});

it('stays closed when its filing is unmarked in another tab and comes back', async () => {
  const app = await open();
  await pressRecord(app, 'Record payment');
  expect(amountField()).toHaveValue('120.00');
  await app.meanwhile([{ sql: 'DELETE FROM tax_filings' }]);
  await refresh();
  await waitFor(() => {
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  await app.meanwhile([q3({ filedFigures: [figure(15000, 3000)] })]);
  await refresh();
  await screen.findByRole('button', { name: /^Record payment/ });
  expect(screen.queryByRole('dialog')).toBeNull();
});
