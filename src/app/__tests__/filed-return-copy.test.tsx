import { accountStatement, entrySeed, testAccount } from '@/db/testing';
import type { AccountId, BookId, CivilDate } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { openFiled } from './helpers/filed-app';
import { startClock } from './helpers/schedule-app';
import { purchase, sale, taxSeed } from './helpers/tax-entry-seed';
import { taxFiling } from './helpers/tax-filing-seed';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
beforeEach(() => {
  startClock();
  window.sessionStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
});

const TITLE = 'Change a filed return?';
const ONE =
  'This entry is dated inside Q3 2026, which you already filed. Copying it changes that return.';

/** Copy is offered on a Closed Account only. Its copy takes the target Account's Book, else Home. */
const CLOSED = accountStatement(
  testAccount({ id: 'old' as AccountId, name: 'Old card', sortOrder: 7, isClosed: true }),
);
const BUSINESS = 'Business Chequing · CAD';
const HOME = 'Cash · CAD';
const onOld = { accountId: 'old' as AccountId };
// The q3 filing covers the Shop rows of August; `free` is in October and `rent` is in Home.
const ENTRIES = entrySeed([
  sale('order', onOld),
  sale('invoice', onOld),
  sale('free', { ...onOld, occurredOn: '2026-10-10' as CivilDate }),
  purchase('rent', { ...onOld, bookId: 'home' as BookId }),
]);

function open(path = '/entries') {
  const view = openFiled(path, taxSeed(CLOSED, taxFiling('q3'), ...ENTRIES));
  const { user, rows } = view;
  /** The Books of every Entry with `title`: the original and its copies. */
  const books = async (title: string) =>
    (await rows<{ book_id: string }>('SELECT book_id FROM entries WHERE title = ?', [title]))
      .map((row) => row.book_id)
      .sort();
  const press = async (name: string) => user.click(await screen.findByRole('button', { name }));
  const copyDialog = () => screen.findByRole('dialog', { name: 'Copy to account' });
  /** From the editor's footer or the Selection bar: open the picker, choose, Copy. */
  const copyTo = async (option: string) => {
    await press('Copy to account…');
    const dialog = await copyDialog();
    await user.click(within(dialog).getByRole('combobox', { name: 'Account' }));
    await user.click(screen.getByRole('option', { name: option }));
    await user.click(within(dialog).getByRole('button', { name: 'Copy' }));
  };
  const tick = async (...titles: string[]) => {
    for (const title of titles) {
      await user.click(await screen.findByRole('checkbox', { name: `Select ${title}` }));
    }
  };
  return { ...view, books, press, copyDialog, copyTo, tick };
}

const question = () => screen.findByRole('dialog', { name: TITLE });
const noQuestion = () => {
  expect(screen.queryByRole('dialog', { name: TITLE })).toBeNull();
};
const noToast = () => {
  expect(document.querySelector('[data-sonner-toast]')).toBeNull();
};

describe('copying one Entry and filed returns', () => {
  it('asks before a copy lands in a filed period, then writes one copy', async () => {
    const view = open('/entries/order');
    await view.copyTo(BUSINESS);
    const asked = await question();
    expect(asked).toHaveTextContent(ONE);
    expect(await view.books('order')).toEqual(['shop']);
    await view.user.click(within(asked).getByRole('button', { name: 'Copy anyway' }));
    expect(await screen.findByText(/^Copied to Business Chequing\./)).toBeVisible();
    expect(await view.books('order')).toEqual(['shop', 'shop']);
  });

  it.each([
    ['is dated in a free month', 'free', BUSINESS, ['shop', 'shop']],
    ['lands in Home, though its source is covered', 'order', HOME, ['home', 'shop']],
  ])('asks nothing when the copy %s', async (_, title, target, books) => {
    const view = open(`/entries/${title}`);
    await view.copyTo(target);
    expect(await screen.findByText(/^Copied to /)).toBeVisible();
    noQuestion();
    expect(await view.books(title)).toEqual(books);
  });

  it('asks when a copy of a Home Entry lands in a Business Book', async () => {
    const view = open('/entries/rent');
    await view.copyTo(BUSINESS);
    expect(await question()).toHaveTextContent(ONE);
  });

  it('writes nothing and says nothing on "Go back", and the same copy works next time', async () => {
    const view = open('/entries/order');
    await view.copyTo(BUSINESS);
    await view.user.click(within(await question()).getByRole('button', { name: 'Go back' }));
    await waitFor(noQuestion);
    noToast();
    expect(screen.getByRole('dialog', { name: 'Edit entry' })).toBeVisible();
    expect(await view.books('order')).toEqual(['shop']);
    await view.copyTo(BUSINESS);
    await view.user.click(within(await question()).getByRole('button', { name: 'Copy anyway' }));
    expect(await screen.findByText(/^Copied to Business Chequing\./)).toBeVisible();
    expect(await view.books('order')).toEqual(['shop', 'shop']);
  });

  it('says so when the filings cannot be read, writes nothing and can be tried again', async () => {
    const view = open('/entries/order');
    await screen.findByRole('button', { name: 'Copy to account…' });
    view.fail('tax_filings');
    await view.copyTo(BUSINESS);
    expect(await screen.findByText('Could not copy this entry.')).toBeVisible();
    noQuestion();
    view.fail('no_such_table'); // the filings can be read again
    expect(await view.books('order')).toEqual(['shop']);
    await view.copyTo(BUSINESS);
    await view.user.click(within(await question()).getByRole('button', { name: 'Copy anyway' }));
    expect(await screen.findByText(/^Copied to Business Chequing\./)).toBeVisible();
    expect(await view.books('order')).toEqual(['shop', 'shop']);
  });
});

describe('copying several Entries and filed returns', () => {
  it('asks one question for the selection, and Undo asks nothing', async () => {
    const view = open();
    await view.tick('order', 'invoice');
    await view.copyTo(BUSINESS);
    const asked = await question();
    expect(asked).toHaveTextContent(
      '2 entries are dated inside Q3 2026, which you already filed. Copying them changes that return.',
    );
    await view.user.click(within(asked).getByRole('button', { name: 'Copy anyway' }));
    expect(await screen.findByText(/^Copied 2 to Business Chequing\./)).toBeVisible();
    noQuestion();
    expect(await view.books('order')).toEqual(['shop', 'shop']);
    await view.press('Undo');
    await waitFor(async () => {
      expect(await view.books('order')).toEqual(['shop']);
    });
    noQuestion();
  });

  it('keeps the selection and the dialog on "Go back", and a second try works', async () => {
    const view = open();
    await view.tick('order', 'invoice');
    await view.copyTo(BUSINESS);
    await view.user.click(within(await question()).getByRole('button', { name: 'Go back' }));
    const dialog = await view.copyDialog();
    const copy = within(dialog).getByRole('button', { name: 'Copy' });
    await waitFor(() => {
      expect(copy).toBeEnabled();
    });
    noQuestion();
    noToast();
    expect(screen.getByText(/^2 selected/)).toBeInTheDocument();
    expect(await view.books('order')).toEqual(['shop']);
    await view.user.click(copy);
    await view.user.click(within(await question()).getByRole('button', { name: 'Copy anyway' }));
    expect(await screen.findByText(/^Copied 2 to Business Chequing\./)).toBeVisible();
    expect(await view.books('invoice')).toEqual(['shop', 'shop']);
  });
});
