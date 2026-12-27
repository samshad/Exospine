import { bookSeed, entrySeed, testBook } from '@/db/testing';
import { type AccountId, type BookId, type CivilDate, type Entry, HOME_BOOK_ID } from '@/domain';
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
  'This entry is dated inside Q3 2026, which you already filed. Saving changes that return.';
const STUDIO = bookSeed([testBook({ id: 'studio' as BookId, name: 'Studio', sortOrder: 2 })]);

type Row = Record<'category_id' | 'book_id' | 'account_id', string>;

/** The Entries list over a Q3 2026 filing, which covers every Shop row dated in August. */
function open(...entries: Entry[]) {
  const view = openFiled('/entries', taxSeed(...STUDIO, taxFiling('q3'), ...entrySeed(entries)));
  const { user, rows } = view;
  const stored = async (id: string) =>
    (await rows<Row>('SELECT category_id, book_id, account_id FROM entries WHERE id = ?', [id]))[0];
  const tick = async (...titles: string[]) => {
    for (const title of titles) {
      await user.click(await screen.findByRole('checkbox', { name: `Select ${title}` }));
    }
  };
  const press = async (name: string) => user.click(await screen.findByRole('button', { name }));
  /** Opens the bulk Category dialog and picks; a change of side asks to be a refund first. */
  const changeCategory = async (name: string, side?: 'Income') => {
    await press('Category');
    const dialog = await screen.findByRole('dialog');
    if (side !== undefined) await user.click(within(dialog).getByRole('radio', { name: side }));
    await user.click(within(dialog).getByRole('button', { name }));
    await user.click(within(dialog).getByRole('button', { name: 'Change' }));
    if (side !== undefined) await press('Change');
  };
  const pick = async (action: 'Book' | 'Account', option: string) => {
    await press(action);
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('combobox', { name: action }));
    await user.click(screen.getByRole('option', { name: option }));
    await press('Move');
  };
  return { ...view, stored, tick, press, changeCategory, pick };
}

const question = () => screen.findByRole('dialog', { name: TITLE });
const noQuestion = () => {
  expect(screen.queryByRole('dialog', { name: TITLE })).toBeNull();
};

describe('bulk Category and filed returns', () => {
  it('asks one question for a Category on the other side, then writes', async () => {
    const view = open(purchase('rent'));
    await view.tick('rent');
    await view.changeCategory('Salary', 'Income');
    const asked = await question();
    expect(asked).toHaveTextContent(ONE);
    expect(await view.stored('rent')).toMatchObject({ category_id: 'cat-groceries' });
    await view.user.click(within(asked).getByRole('button', { name: 'Save anyway' }));
    expect(await screen.findByText('1 changed to Salary.')).toBeVisible();
    expect(await view.stored('rent')).toMatchObject({ category_id: 'cat-salary' });
  });

  it('asks nothing for a Category on the same side', async () => {
    const view = open(purchase('rent'));
    await view.tick('rent');
    await view.changeCategory('Dining Out');
    expect(await screen.findByText('1 changed to Dining Out.')).toBeVisible();
    noQuestion();
    expect(await view.stored('rent')).toMatchObject({ category_id: 'cat-dining-out' });
  });

  it('asks nothing on Undo, and puts the rows back', async () => {
    const view = open(purchase('rent'));
    await view.tick('rent');
    await view.changeCategory('Salary', 'Income');
    await view.user.click(within(await question()).getByRole('button', { name: 'Save anyway' }));
    await view.press('Undo');
    await waitFor(async () => {
      expect(await view.stored('rent')).toMatchObject({ category_id: 'cat-groceries' });
    });
    noQuestion();
  });

  it('writes nothing and shows the usual message when the filings cannot be read', async () => {
    const view = open(purchase('rent'));
    await view.tick('rent');
    await screen.findByRole('button', { name: 'Category' });
    view.fail('tax_filings');
    await view.changeCategory('Salary', 'Income');
    expect(await screen.findByText('Could not change the category.')).toBeVisible();
    noQuestion();
    expect(await view.rows('SELECT category_id FROM entries')).toEqual([
      { category_id: 'cat-groceries' },
    ]);
  });
});

describe('bulk Book and filed returns', () => {
  it.each(['Studio', 'Home'])('asks when the rows move to %s', async (book) => {
    const view = open(purchase('rent'));
    await view.tick('rent');
    await view.pick('Book', book);
    const asked = await question();
    expect(asked).toHaveTextContent(ONE);
    await view.user.click(within(asked).getByRole('button', { name: 'Save anyway' }));
    expect(await screen.findByText(`1 moved to ${book}.`)).toBeVisible();
    expect(await view.stored('rent')).toMatchObject({ book_id: book.toLowerCase() });
  });

  it('keeps the "Move to Book" dialog at its width with a long Book name', async () => {
    const view = open(purchase('rent'));
    await view.tick('rent');
    await view.press('Book');
    expect(await screen.findByRole('dialog')).toHaveClass('grid-cols-1');
  });

  it('counts one covered Entry out of several picked', async () => {
    const view = open(
      purchase('rent'),
      purchase('paper', { occurredOn: '2026-10-10' as CivilDate }),
    );
    await view.tick('rent', 'paper');
    await view.pick('Book', 'Studio');
    expect(await question()).toHaveTextContent(
      '1 entry is dated inside Q3 2026, which you already filed. Saving it changes that return.',
    );
  });

  it('keeps the selection and the dialog on "Go back", and a second try works', async () => {
    const view = open(purchase('rent'));
    await view.tick('rent');
    await view.pick('Book', 'Studio');
    await view.user.click(within(await question()).getByRole('button', { name: 'Go back' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Move' })).toBeEnabled();
    });
    noQuestion();
    expect(screen.getByRole('dialog')).toHaveTextContent('Move to Book · 1 of 1');
    expect(document.querySelector('[data-sonner-toast]')).toBeNull();
    expect(screen.getByText(/^1 selected/)).toBeInTheDocument();
    expect(await view.stored('rent')).toMatchObject({ book_id: 'shop' });
    await view.press('Move');
    await view.user.click(within(await question()).getByRole('button', { name: 'Save anyway' }));
    expect(await screen.findByText('1 moved to Studio.')).toBeVisible();
    expect(await view.stored('rent')).toMatchObject({ book_id: 'studio' });
  });
});

describe('bulk Account and filed returns', () => {
  it('asks when the Book follows out of the filed Book', async () => {
    const view = open(sale('order'));
    await view.tick('order');
    await view.pick('Account', 'Cash · CAD');
    const asked = await question();
    expect(asked).toHaveTextContent(ONE);
    expect(await view.stored('order')).toMatchObject({ account_id: 'biz', book_id: 'shop' });
    await view.user.click(within(asked).getByRole('button', { name: 'Save anyway' }));
    expect(await screen.findByText('1 moved to Cash. 1 is now in Home.')).toBeVisible();
    expect(await view.stored('order')).toMatchObject({ account_id: 'default', book_id: 'home' });
  });

  it('asks when the Book follows into the filed Book', async () => {
    const view = open(sale('order', { accountId: 'default' as AccountId, bookId: HOME_BOOK_ID }));
    await view.tick('order');
    await view.pick('Account', 'Business Chequing · CAD');
    const asked = await question();
    expect(asked).toHaveTextContent(ONE);
    await view.user.click(within(asked).getByRole('button', { name: 'Save anyway' }));
    expect(await screen.findByText(/1 is now in Shop\./)).toBeVisible();
    expect(await view.stored('order')).toMatchObject({ account_id: 'biz', book_id: 'shop' });
  });

  it('asks nothing when the Book stays', async () => {
    const view = open(sale('order', { accountId: 'default' as AccountId }));
    await view.tick('order');
    await view.pick('Account', 'Business Chequing · CAD');
    expect(await screen.findByText('1 moved to Business Chequing.')).toBeVisible();
    noQuestion();
    expect(await view.stored('order')).toMatchObject({ account_id: 'biz', book_id: 'shop' });
  });

  it('keeps the Book and asks nothing when the old Account no longer exists', async () => {
    const view = open(sale('order', { accountId: 'gone' as AccountId }));
    await view.tick('order');
    await view.pick('Account', 'Cash · CAD');
    expect(await screen.findByText('1 moved to Cash.')).toBeVisible();
    noQuestion();
    expect(await view.stored('order')).toMatchObject({ account_id: 'default', book_id: 'shop' });
  });

  it('counts only the row whose filed Book changes', async () => {
    const view = open(
      sale('order'),
      sale('by-hand', { bookId: 'studio' as BookId, occurredOn: '2026-08-11' as CivilDate }),
    );
    await view.tick('order', 'by-hand');
    await view.pick('Account', 'Cash · CAD');
    expect(await question()).toHaveTextContent(
      '1 entry is dated inside Q3 2026, which you already filed. Saving it changes that return.',
    );
  });
});
