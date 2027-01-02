import type { Statement, StartupResult } from '@/db';
import {
  accountStatement,
  bookSeed,
  entrySeed,
  loanStatement,
  testAccount,
  testBook,
  testEntry,
  testLoan,
} from '@/db/testing';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import {
  type AccountId,
  type BookId,
  type BudgetId,
  type CivilDate,
  type Entry,
  type EntryId,
  HOME_BOOK_ID,
} from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';
import { HST, SHOP, taxSeed } from './helpers/tax-entry-seed';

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

const NAMES: Record<string, string> = { home: 'Home', shop: 'Shop', side: 'Side', old: 'Oldbiz' };

const book = (id: string, extra = {}) =>
  testBook({ id: id as BookId, name: NAMES[id] ?? id, ...extra });

const account = (id: string, name: string, defaultBookId: string | null) =>
  accountStatement(
    testAccount({ id: id as AccountId, name, defaultBookId: defaultBookId as BookId | null }),
  );

const BASE: readonly Statement[] = [
  ...ONBOARDED,
  ...bookSeed([book('shop'), book('side'), book('old', { isArchived: true })]),
  { sql: "UPDATE books SET is_archived = 1 WHERE id = 'old'", params: [] },
  account('chq', 'Chequing', 'home'),
  account('sav', 'Savings', 'home'),
  account('biz', 'Shopbank', 'shop'),
  account('sidebank', 'Sidebank', 'side'),
  account('nob', 'Nobook', null),
  account('nob2', 'Nobooktwo', null),
];

const source = (bookId: string, accountId = 'chq', extra: Partial<Entry> = {}) =>
  testEntry({
    id: 'src' as EntryId,
    title: 'Lunch',
    accountId: accountId as AccountId,
    bookId: bookId as BookId,
    occurredOn: '2026-12-10' as CivilDate,
    ...extra,
  });

const WAITING: Partial<Entry> = {
  status: 'scheduled',
  scheduleKind: 'repeating',
  repeatEvery: 1,
  repeatUnit: 'monthly',
  seriesId: 's1',
  occurredOn: '2026-12-20' as CivilDate,
  dueOn: '2026-12-20' as CivilDate,
  seriesOn: '2026-12-20' as CivilDate,
};

type Row = Record<string, string | number | null>;
type User = ReturnType<typeof userEvent.setup>;

function open(path: string, seed: readonly Statement[]) {
  const opened: Extract<StartupResult, { kind: 'ready' }>['database'][] = [];
  const base = memoryStart([...BASE, ...seed]);
  const start = async () => {
    const result = await base();
    if (result.kind === 'ready') opened.push(result.database);
    return result;
  };
  renderApp({ path, start });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  /** Rows written by the app: every row not seeded. */
  const made = async () =>
    (await opened[0]?.client.query<Row>(
      "SELECT * FROM entries WHERE id <> 'src' ORDER BY created_at, id",
    )) ?? [];
  /** The seeded row as it stands now. */
  const stored = async () =>
    (await opened[0]?.client.query<Row>("SELECT * FROM entries WHERE id = 'src'"))?.[0];
  return { user, made, stored };
}

const CAR_LOAN = loanStatement(
  testLoan({
    name: 'Car loan',
    direction: 'borrowed',
    countedCategoryId: 'cat-groceries' as never,
  }),
);

async function openCopy(entry: Entry, more: readonly Statement[] = []) {
  const app = open('/entries/src', [...more, ...entrySeed([entry])]);
  const edit = await screen.findByRole('dialog', { name: 'Edit entry' });
  await app.user.click(await within(edit).findByRole('button', { name: 'Duplicate' }));
  const dialog = await screen.findByRole('dialog', { name: 'New entry' });
  await within(dialog).findByLabelText('Amount');
  return { ...app, dialog };
}

const shown = (dialog: HTMLElement) =>
  within(dialog).getByRole('combobox', { name: 'Book' }).textContent;
const named = (id: unknown) => NAMES[String(id)] ?? String(id);

async function pick(user: User, dialog: HTMLElement, field: string, option: RegExp) {
  await user.click(within(dialog).getByRole('combobox', { name: field }));
  await user.click(await screen.findByRole('option', { name: option }));
}

async function save(user: User, dialog: HTMLElement, made: () => Promise<Row[]>) {
  await user.click(within(dialog).getByRole('button', { name: 'Save' }));
  await waitFor(async () => {
    expect(await made()).toHaveLength(1);
  });
  return (await made())[0];
}

/** "Save & add another" on the copy; answers the first saved row once the next form is ready. */
async function saveAndAddAnother(user: User, dialog: HTMLElement, made: () => Promise<Row[]>) {
  await user.click(within(dialog).getByRole('button', { name: 'Save & add another' }));
  await waitFor(async () => {
    expect(await made()).toHaveLength(1);
  });
  await waitFor(() => {
    expect(within(dialog).getByLabelText('Amount')).toHaveValue('');
  });
  return (await made())[0];
}

async function saveNext(user: User, dialog: HTMLElement, made: () => Promise<Row[]>) {
  await user.type(within(dialog).getByLabelText('Amount'), '5');
  await user.click(within(dialog).getByRole('button', { name: 'Groceries' }));
  await user.click(within(dialog).getByRole('button', { name: 'Save' }));
  await waitFor(async () => {
    expect(await made()).toHaveLength(2);
  });
  return (await made()).find((row) => row.amount === 500);
}

/** [case, source Book, source Account, Account then picked on the copy, Book shown and saved] */
const COPIES = [
  ['1: an untouched copy keeps the Book picked by hand', 'shop', 'chq', null, 'Shop'],
  ['4: an archived Book gives the Home Account its default', 'old', 'chq', null, 'Home'],
  ['4: an archived Book gives the Shop Account its default', 'old', 'biz', null, 'Shop'],
  ['5: an old default Book follows to a new default', 'home', 'chq', /Shopbank/, 'Shop'],
  ['6: an old default Book gives way on no default', 'shop', 'biz', /Nobook ·/, 'Home'],
  ['7: a hand pick stays on an Account with a default', 'shop', 'chq', /Sidebank/, 'Shop'],
  ['7: a hand pick stays on an Account with none', 'shop', 'chq', /Nobook ·/, 'Shop'],
  ['8: no default before takes the new default', 'shop', 'nob', /Sidebank/, 'Side'],
  ['9: no default on either side keeps the Book', 'shop', 'nob', /Nobooktwo/, 'Shop'],
] as const;

describe("a saved Entry's Book on an Account change", () => {
  async function openSaved(entry: Entry, more: readonly Statement[] = []) {
    const app = open('/entries/src', [...more, ...entrySeed([entry])]);
    const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
    await within(dialog).findByLabelText('Amount');
    return { ...app, dialog };
  }

  async function moveAndSave(user: User, dialog: HTMLElement, want: string) {
    await pick(user, dialog, 'Account', /Shopbank/);
    expect(shown(dialog)).toBe(want);
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
  }

  it('follows the Account, shown and stored', async () => {
    const { user, dialog, stored } = await openSaved(source('home'));
    await moveAndSave(user, dialog, 'Shop');
    await waitFor(async () => {
      expect(await stored()).toMatchObject({ account_id: 'biz', book_id: 'shop' });
    });
  });

  it('stays on a loan payment, shown and stored', async () => {
    const loan = testLoan({ countedCategoryId: 'cat-groceries' as never });
    const payment = source('home', 'chq', { kind: 'loan-payment', loanId: loan.id });
    const { user, dialog, stored } = await openSaved(payment, [loanStatement(loan)]);
    await moveAndSave(user, dialog, 'Home');
    await waitFor(async () => {
      expect(await stored()).toMatchObject({ account_id: 'biz', book_id: 'home' });
    });
  });
});

describe('a copy saves the Book its form shows', () => {
  it.each(COPIES)('case %s', async (_name, bookId, from, to, want) => {
    const { user, dialog, made } = await openCopy(source(bookId, from));
    if (to !== null) await pick(user, dialog, 'Account', to);
    expect(shown(dialog)).toBe(want);
    const row = await save(user, dialog, made);
    expect(named(row?.book_id)).toBe(want);
  });

  it('case 2: a copy of a waiting Entry keeps its Book', async () => {
    const { user, dialog, made } = await openCopy(source('shop', 'chq', WAITING));
    expect(shown(dialog)).toBe('Shop');
    const row = await save(user, dialog, made);
    expect(row?.status).toBe('scheduled');
    expect(named(row?.book_id)).toBe('Shop');
  });

  it('case 3: a copy given a Loan link keeps its Book', async () => {
    const { user, dialog, made } = await openCopy(source('shop'), [CAR_LOAN]);
    await pick(user, dialog, 'Loan', /Car loan/);
    expect(shown(dialog)).toBe('Shop');
    const row = await save(user, dialog, made);
    expect(row?.kind).toMatch(/loan/);
    expect(named(row?.book_id)).toBe('Shop');
  });

  it('case 10: a Book picked on the copy stays through an Account change', async () => {
    const { user, dialog, made } = await openCopy(source('shop'));
    await pick(user, dialog, 'Book', /^Side$/);
    await pick(user, dialog, 'Account', /Shopbank/);
    expect(shown(dialog)).toBe('Side');
    const row = await save(user, dialog, made);
    expect(named(row?.book_id)).toBe('Side');
  });
});

describe('Save & add another on a copy', () => {
  it('case 11: the first save and the next Entry both take the Book shown', async () => {
    const { user, dialog, made } = await openCopy(source('shop'));
    expect(shown(dialog)).toBe('Shop');
    const first = await saveAndAddAnother(user, dialog, made);
    expect(named(first?.book_id)).toBe('Shop');
    expect(shown(dialog)).toBe('Shop');
    const second = await saveNext(user, dialog, made);
    expect(named(second?.book_id)).toBe('Shop');
  });

  it.each([
    ['12: a hand-picked Book still stays', 'shop', 'Shop'],
    ['13: an old default Book still follows', 'home', 'Side'],
  ])('case %s on the next Account change', async (_name, bookId, want) => {
    const { user, dialog, made } = await openCopy(source(bookId));
    await saveAndAddAnother(user, dialog, made);
    await pick(user, dialog, 'Account', /Sidebank/);
    expect(shown(dialog)).toBe(want);
    const second = await saveNext(user, dialog, made);
    expect(named(second?.book_id)).toBe(want);
  });
});

describe('a saved Entry', () => {
  it('keeps the Book its form shows when it is given a Loan link', async () => {
    const { user, stored } = open('/entries/src', [CAR_LOAN, ...entrySeed([source('shop')])]);
    const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
    await within(dialog).findByRole('combobox', { name: 'Loan' });
    await pick(user, dialog, 'Loan', /Car loan/);
    expect(shown(dialog)).toBe('Shop');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(async () => {
      expect((await stored())?.kind).toMatch(/loan/);
    });
    expect(named((await stored())?.book_id)).toBe('Shop');
  });
});

describe('a plain new Entry', () => {
  it('case 14: takes the Book of each Account picked', async () => {
    const { user, made } = open('/entries/new', []);
    const dialog = await screen.findByRole('dialog', { name: 'New entry' });
    await user.type(await within(dialog).findByLabelText('Amount'), '5');
    await user.click(within(dialog).getByRole('button', { name: 'Groceries' }));
    await pick(user, dialog, 'Account', /Chequing/);
    expect(shown(dialog)).toBe('Home');
    await pick(user, dialog, 'Account', /Shopbank/);
    expect(shown(dialog)).toBe('Shop');
    await pick(user, dialog, 'Account', /Nobook ·/);
    expect(shown(dialog)).toBe('Home');
    const row = await save(user, dialog, made);
    expect(named(row?.book_id)).toBe('Home');
  });
});

/** A copy of an untaxed Shop Entry on a Chequing Account whose default Book is Home. */
async function openSectionCopy() {
  const trip = testBudget({
    id: 'b-trip' as BudgetId,
    name: 'Shop fit-out',
    kind: 'manual',
    bookId: SHOP.id,
  });
  const chq = testAccount({
    id: 'chq' as AccountId,
    name: 'Chequing',
    defaultBookId: HOME_BOOK_ID,
  });
  const untaxed = testEntry({
    id: 'src' as EntryId,
    accountId: 'chq' as AccountId,
    bookId: SHOP.id,
  });
  const base = memoryStart(
    taxSeed(HST, accountStatement(chq), budgetStatement(trip), ...entrySeed([untaxed])),
  );
  let result: StartupResult | undefined;
  renderApp({ path: '/entries/src', start: async () => (result ??= await base()) });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const edit = await screen.findByRole('dialog', { name: 'Edit entry' });
  await user.click(await within(edit).findByRole('button', { name: 'Duplicate' }));
  const dialog = await screen.findByRole('dialog', { name: 'New entry' });
  await within(dialog).findByLabelText('Amount');
  const made = async () => {
    if (result?.kind !== 'ready') throw new Error('not ready');
    return result.database.client.query(
      "SELECT book_id, manual_budget_id, tax_rate_id FROM entries WHERE id <> 'src'",
    );
  };
  const pickOption = async (field: string, option: string) => {
    await user.click(await within(dialog).findByRole('combobox', { name: field }));
    await user.click(await screen.findByRole('option', { name: option }));
  };
  const saveCopy = async () => {
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(async () => {
      expect(await made()).toHaveLength(1);
    });
    return (await made())[0];
  };
  return { dialog, pickOption, saveCopy };
}

const pressed = (dialog: HTMLElement, name: string) =>
  within(dialog).getByRole('button', { name }).getAttribute('aria-pressed');

describe('the sections of a copy agree with its save', () => {
  it('offers a Budget of the Book shown and saves it with that Book', async () => {
    const { dialog, pickOption, saveCopy } = await openSectionCopy();
    expect(shown(dialog)).toBe('Shop');
    await pickOption('Budget', 'Shop fit-out');
    expect(await saveCopy()).toMatchObject({ book_id: 'shop', manual_budget_id: 'b-trip' });
  });

  it('saves a tax rate picked on the copy together with the Book shown', async () => {
    const { dialog, saveCopy } = await openSectionCopy();
    expect(shown(dialog)).toBe('Shop');
    within(dialog).getByRole('button', { name: 'HST 14%' }).click();
    await waitFor(() => {
      expect(pressed(dialog, 'HST 14%')).toBe('true');
    });
    expect(await saveCopy()).toMatchObject({ book_id: 'shop', tax_rate_id: 'hst' });
  });
});
