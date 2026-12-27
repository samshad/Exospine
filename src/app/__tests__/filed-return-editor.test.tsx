import type { Statement, StartupResult } from '@/db';
import { accountStatement, bookSeed, entrySeed, testAccount, testBook } from '@/db/testing';
import type { AccountId, BookId, CivilDate, Entry } from '@/domain';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { pressBeside } from './helpers/press-beside';
import { memoryStart, renderApp } from './helpers/render-app';
import { purchase, sale, SHOP, TAX_ON, taxSeed } from './helpers/tax-entry-seed';
import { taxFiling } from './helpers/tax-filing-seed';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

const BANNER = 'This date falls in a filed period (Q3 2026). Saving may change a filed return.';
const ASKED =
  'This entry is dated inside Q3 2026, which you already filed. Saving changes that return.';
const Q3 = taxFiling('q3');
const day = (value: string) => value as CivilDate;

/** Opens `path` over the seed; `saved()` reads every stored Entry. */
async function open(path: string, seed: readonly Statement[]) {
  let result: StartupResult | undefined;
  const base = memoryStart(seed);
  const view = renderApp({ path, start: async () => (result ??= await base()) });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const name = path.startsWith('/entries/new') ? 'New entry' : 'Edit entry';
  const dialog = await screen.findByRole('dialog', { name });
  const amount = await within(dialog).findByLabelText('Amount');
  const saved = async () => {
    if (result?.kind !== 'ready') throw new Error('not ready');
    return result.database.client.query<Record<string, string | number | null>>(
      `SELECT title, note, category_id, account_id, amount, occurred_on, book_id, status
       FROM entries ORDER BY created_at, id`,
    );
  };
  const setDate = (value: string) => {
    fireEvent.change(within(dialog).getByLabelText('Pick a date'), { target: { value } });
  };
  const retype = async (label: string, text: string) => {
    const field = within(dialog).getByLabelText(label);
    await user.clear(field);
    await user.type(field, text);
  };
  const save = () => user.click(within(dialog).getByRole('button', { name: 'Save' }));
  const question = () => screen.findByRole('dialog', { name: 'Change a filed return?' });
  const closed = () =>
    waitFor(() => {
      expect(screen.queryByRole('dialog', { name })).not.toBeInTheDocument();
    });
  return { ...view, user, dialog, amount, saved, setDate, retype, save, question, closed };
}

const edit = (entry: Entry, ...more: Statement[]) =>
  open(`/entries/${entry.id}`, taxSeed(Q3, ...entrySeed([entry]), ...more));

const banners = (dialog: HTMLElement) =>
  within(dialog)
    .queryAllByRole('status')
    .map((note) => note.textContent)
    .filter((text) => text.startsWith('This date falls'));

describe('Filed-period banner', () => {
  it('shows for a Business Entry and follows the date and the Book', async () => {
    const { user, dialog, setDate } = await edit(sale('s1'));
    await waitFor(() => {
      expect(banners(dialog)).toEqual([BANNER]);
    });
    setDate('2026-11-05');
    await waitFor(() => {
      expect(banners(dialog)).toEqual([]);
    });
    setDate('2026-07-01');
    await waitFor(() => {
      expect(banners(dialog)).toEqual([BANNER]);
    });
    await user.click(within(dialog).getByRole('combobox', { name: 'Book' }));
    await user.click(await screen.findByRole('option', { name: 'Home' }));
    await waitFor(() => {
      expect(banners(dialog)).toEqual([]);
    });
  });

  it.each([
    ['a Closed Account, which cannot be saved', true, []],
    ['an open Account', false, [BANNER]],
  ])('on %s', async (_, isClosed, expected) => {
    const till = testAccount({ id: 'till' as AccountId, name: 'Till', sortOrder: 9, isClosed });
    const { dialog } = await edit(sale('s1', { accountId: till.id }), accountStatement(till));
    await waitFor(() => {
      expect(banners(dialog)).toEqual(expected);
    });
  });

  it('is hidden with Tax off, and the question still comes', async () => {
    const seed = taxSeed(Q3, ...entrySeed([sale('s1')])).filter((one) => one !== TAX_ON);
    const { dialog, retype, save, question } = await open('/entries/s1', seed);
    await retype('Amount', '200');
    expect(banners(dialog)).toEqual([]);
    await save();
    expect(await question()).toHaveTextContent(ASKED);
  });
});

describe('The question on Save', () => {
  it('"Go back" keeps the form and writes nothing; "Save anyway" then saves', async () => {
    const { user, amount, retype, save, question, saved, closed } = await edit(sale('s1'));
    await retype('Amount', '200');
    await save();
    const asked = await question();
    expect(asked).toHaveTextContent(ASKED);
    await user.click(within(asked).getByRole('button', { name: 'Go back' }));
    expect(amount).toHaveValue('200');
    expect((await saved())[0]?.amount).toBe(11300);
    expect(screen.queryByText(/^Saved/)).not.toBeInTheDocument();
    await save();
    await user.click(within(await question()).getByRole('button', { name: 'Save anyway' }));
    await closed();
    expect(await screen.findByText(/^Saved/)).toBeInTheDocument();
    expect((await saved())[0]?.amount).toBe(20000);
  });

  it('asks for an untaxed Entry and names every period with "those returns"', async () => {
    const months = ['03', '05', '06'].map((month, at) =>
      taxFiling(`m${String(at)}`, {
        periodStart: day(`2026-${month}-01`),
        periodEnd: day(`2026-${month}-30`),
      }),
    );
    const year = taxFiling('y', {
      periodStart: day('2026-01-01'),
      periodEnd: day('2026-12-31'),
    });
    const untaxed = purchase('p1', { taxRate: null, taxAmount: null });
    const { setDate, retype, save, question } = await edit(untaxed, ...months, year);
    setDate('2026-09-10');
    await retype('Amount', '200');
    await save();
    expect(await question()).toHaveTextContent(
      'This entry is dated inside 2026, Q3 2026, which you already filed. Saving changes those returns.',
    );
  });

  it.each([
    ['out of a filed period', '2026-08-10', '2026-11-05'],
    ['into a filed period', '2026-11-05', '2026-08-10'],
  ])('asks on a move %s', async (_, from, to) => {
    const { setDate, save, question } = await edit(sale('s1', { occurredOn: day(from) }));
    setDate(to);
    await save();
    expect(await question()).toHaveTextContent(ASKED);
  });

  it.each([
    ['out of a filed Business Book into Home', SHOP.id, 'Home'],
    ['from Home into a filed Business Book', 'home' as BookId, 'Shop'],
  ])('asks on a move %s', async (_, from, to) => {
    const { user, dialog, save, question } = await edit(sale('s1', { bookId: from }));
    await user.click(within(dialog).getByRole('combobox', { name: 'Book' }));
    await user.click(await screen.findByRole('option', { name: to }));
    await save();
    expect(await question()).toHaveTextContent(ASKED);
  });

  // Guard only: red when `after` in `filedRowsOfSave` ignores the built Entry's values.
  it('saves a title, a note, a same-side Category and a same-currency Account with no question', async () => {
    const till = testAccount({ id: 'till' as AccountId, name: 'Till', sortOrder: 9 });
    const { user, dialog, retype, save, saved, closed } = await edit(
      purchase('p1'),
      accountStatement({
        ...till,
        currency: 'CAD' as typeof till.currency,
        defaultBookId: SHOP.id,
      }),
    );
    await retype('Title (optional)', 'Paper');
    await user.click(within(dialog).getByRole('button', { name: 'Transport' }));
    await user.click(within(dialog).getByRole('combobox', { name: 'Account' }));
    await user.click(await screen.findByRole('option', { name: /Till/ }));
    await user.click(within(dialog).getByRole('button', { name: 'More options' }));
    await retype('Note (optional)', 'Receipt kept');
    await save();
    await closed();
    expect((await saved())[0]).toMatchObject({
      title: 'Paper',
      note: 'Receipt kept',
      category_id: 'cat-transport',
      account_id: 'till',
    });
  });

  it('keeps the Book and asks nothing when a missing Account is replaced', async () => {
    const gone = sale('s1', { accountId: 'gone' as AccountId });
    const { user, dialog, save, saved, closed } = await edit(gone);
    await user.click(within(dialog).getByRole('combobox', { name: 'Account' }));
    await user.click(await screen.findByRole('option', { name: /Cash/ }));
    await save();
    await closed();
    expect((await saved())[0]).toMatchObject({ account_id: 'default', book_id: 'shop' });
  });

  it('asks before a new Entry in a filed period, and Save works after "Go back"', async () => {
    const { user, dialog, amount, setDate, save, question, saved, closed } = await open(
      '/entries/new',
      taxSeed(Q3),
    );
    await user.type(amount, '8');
    await user.click(within(dialog).getByRole('button', { name: 'Groceries' }));
    await user.click(within(dialog).getByRole('combobox', { name: 'Book' }));
    await user.click(await screen.findByRole('option', { name: 'Shop' }));
    setDate('2026-08-10');
    await waitFor(() => {
      expect(banners(dialog)).toEqual([BANNER]);
    });
    await save();
    await user.click(within(await question()).getByRole('button', { name: 'Go back' }));
    expect(await saved()).toEqual([]);
    expect(screen.queryByText(/^Saved/)).not.toBeInTheDocument();
    await save();
    await user.click(within(await question()).getByRole('button', { name: 'Save anyway' }));
    await closed();
    expect(await saved()).toHaveLength(1);
  });

  /** A new Shop Entry dated in the filed quarter, ready to save. */
  async function newCovered() {
    const opened = await open('/entries/new', taxSeed(Q3));
    const { user, dialog, amount, setDate } = opened;
    await user.type(amount, '8');
    await user.click(within(dialog).getByRole('button', { name: 'Groceries' }));
    await user.click(within(dialog).getByRole('combobox', { name: 'Book' }));
    await user.click(await screen.findByRole('option', { name: 'Shop' }));
    setDate('2026-08-10');
    return opened;
  }

  const questions = () => screen.queryAllByRole('dialog', { name: 'Change a filed return?' });
  const discarding = () => screen.queryByRole('dialog', { name: 'Discard changes?' });

  it('keeps the question on a press beside it, and Escape answers "Go back"', async () => {
    const { user, dialog, amount, question, saved } = await newCovered();
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await question();
    await pressBeside(user);
    expect(questions()).toHaveLength(1);
    expect(discarding()).not.toBeInTheDocument();
    expect(await saved()).toEqual([]);
    await user.keyboard('{Escape}');
    expect(questions()).toEqual([]);
    expect(amount).toHaveValue('8');
    expect(await saved()).toEqual([]);
  });

  it('asks once for a double press of Save and writes once on a double "Save anyway"', async () => {
    const { user, dialog, question, saved, closed } = await newCovered();
    await user.dblClick(within(dialog).getByRole('button', { name: 'Save' }));
    await question();
    expect(questions()).toHaveLength(1);
    await user.dblClick(screen.getByRole('button', { name: 'Save anyway' }));
    await closed();
    expect(
      screen.queryByRole('dialog', { name: 'Change a filed return?' }),
    ).not.toBeInTheDocument();
    expect(screen.getAllByText(/^Saved/)).toHaveLength(1);
    expect(await saved()).toHaveLength(1);
  });

  it('asks on "Save & add another", writes one Entry and starts a fresh form', async () => {
    const { user, dialog, amount, question, saved } = await newCovered();
    await user.click(within(dialog).getByRole('button', { name: 'Save & add another' }));
    const asked = await question();
    expect(asked).toHaveTextContent(ASKED);
    expect(await saved()).toEqual([]);
    await user.click(within(asked).getByRole('button', { name: 'Save anyway' }));
    expect(await screen.findByText('Entry saved')).toBeInTheDocument();
    await waitFor(() => {
      expect(amount).toHaveValue('');
    });
    expect(dialog).toBeInTheDocument();
    expect(await saved()).toHaveLength(1);
  });

  it('asks before a Refund dated in a filed period', async () => {
    const { user, dialog, amount, setDate, save, question } = await open(
      '/entries/new',
      taxSeed(Q3),
    );
    await user.type(amount, '8');
    await user.click(within(dialog).getByRole('switch', { name: 'This is a refund' }));
    await user.click(within(dialog).getByRole('button', { name: 'Groceries' }));
    await user.click(within(dialog).getByRole('combobox', { name: 'Book' }));
    await user.click(await screen.findByRole('option', { name: 'Shop' }));
    setDate('2026-08-10');
    await save();
    expect(await question()).toHaveTextContent(ASKED);
  });

  // Each row is red when `coveredRowOf` (domain) stops asking `countsInReturnTotals`.
  it.each<[string, Partial<Entry>]>([
    ['a waiting Entry', { status: 'scheduled' }],
    ['a Skipped Entry', { status: 'skipped' }],
    ['a Balance Correction', { kind: 'balance-correction', categoryId: null }],
  ])('saves %s with no question', async (_, over) => {
    const { setDate, save, saved, closed } = await edit(
      sale('s1', { taxRate: null, taxAmount: null, ...over }),
    );
    setDate('2026-09-01');
    await save();
    await closed();
    expect((await saved())[0]?.occurred_on).toBe('2026-09-01');
  });

  it('says the Entry could not open, with no form, when the filings cannot be read', async () => {
    renderApp({
      path: '/entries/new',
      start: memoryStart([...taxSeed(), { sql: 'DROP TABLE tax_filings', params: [] }]),
    });
    const dialog = await screen.findByRole('dialog', { name: 'New entry' });
    const failure = 'Could not open the entry. Try again.';
    expect(await within(dialog).findByText(failure)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Close' })).toBeInTheDocument();
    expect(within(dialog).queryByLabelText('Amount')).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();
  });

  it('names the Book of each period when two Books filed it', async () => {
    const other = testBook({ id: 'studio' as BookId, name: 'Studio', sortOrder: 5 });
    const { user, dialog, save, question } = await open(
      '/entries/s1',
      taxSeed(
        ...bookSeed([other]),
        taxFiling('a', { bookId: SHOP.id }),
        taxFiling('b', { bookId: other.id }),
        ...entrySeed([sale('s1')]),
      ),
    );
    await user.click(within(dialog).getByRole('combobox', { name: 'Book' }));
    await user.click(await screen.findByRole('option', { name: 'Studio' }));
    await save();
    expect(await question()).toHaveTextContent(
      'inside Q3 2026 · Shop, Q3 2026 · Studio, which you already filed. Saving changes those returns.',
    );
  });
});
