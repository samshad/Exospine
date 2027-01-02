/** Forms when the count of how often each Category was used fails or is still held (R13, #987). */
import type { Statement } from '@/db';
import { accountStatement, entrySeed, testAccount } from '@/db/testing';
import type { AccountId } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { choice, FULL_PERSON, onToday, used } from './helpers/category-picker';
import { openCounting } from './helpers/held-count';
import { ONBOARDED } from './helpers/render-app';
import { account, figure } from './helpers/tax-payment';
import { settled } from './helpers/tax-payment-seed';
import { taxSeed } from './helpers/tax-entry-seed';
import { PAGE, q3 } from './helpers/tax-filing-screen';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
onToday();

type App = ReturnType<typeof openCounting>;

/** The first 8 of the list; a count that worked would show Pets. */
const FIRST = [
  'Groceries',
  'Dining Out',
  'Bills and Utilities',
  'Housing',
  'Health',
  'Car',
  'Shopping',
  'Other Expense',
];
const USED_PETS: readonly Statement[] = [...FULL_PERSON, ...used('cat-pets', 3)];
/** The retries of a failed read take a while. */
const RETRIES = { timeout: 20_000 };

const closed = () =>
  waitFor(() => {
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

describe('a form after a failed count (R13)', () => {
  it('opens a new Entry with the order of the list, no error, and saves it', async () => {
    const app = openCounting('/entries/new', USED_PETS, { failed: true });
    const form = await screen.findByRole('dialog', { name: 'New entry' });
    await within(form).findByRole('searchbox', { name: 'Search categories' }, RETRIES);

    expect(choice(form).shown()).toEqual(FIRST);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await app.user.type(within(form).getByLabelText('Amount'), '12');
    await app.user.click(choice(form).button('Groceries'));
    await app.user.click(within(form).getByRole('button', { name: 'Save' }));

    await closed();
    expect(
      await app.query("SELECT category_id, amount FROM entries WHERE title NOT LIKE 'Used %'"),
    ).toEqual([{ category_id: 'cat-groceries', amount: 1200 }]);
  }, 40_000);

  it('opens the Loan editor with the order of the list, no error, and saves a Loan', async () => {
    const app = openCounting('/plan/loans/new', USED_PETS, { failed: true });
    const name = await screen.findByLabelText('Loan name', undefined, RETRIES);
    const form = screen.getByRole('dialog', { name: 'New loan' });
    await app.user.click(within(form).getByRole('radio', { name: 'Borrowed' }));
    await app.user.click(within(form).getByRole('radio', { name: /Straight to a purchase/ }));

    expect(choice(form).shown()).toEqual(FIRST);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await app.user.click(choice(form).button('Groceries'));
    await app.user.type(name, 'Sofa');
    await app.user.type(within(form).getByLabelText('Loan amount'), '100');
    await app.user.click(within(form).getByRole('button', { name: 'Save' }));

    await waitFor(async () => {
      expect(await app.query('SELECT name, counted_category_id FROM loans')).toEqual([
        { name: 'Sofa', counted_category_id: 'cat-groceries' },
      ]);
    });
  }, 40_000);
});

const TWO_ACCOUNTS: readonly Statement[] = [
  ...ONBOARDED,
  accountStatement(testAccount({ id: 'sav' as AccountId, name: 'Savings', sortOrder: 6 })),
];

/** Fills the Transfer tab of an open form and saves it. */
async function saveTransfer(app: App, form: HTMLElement) {
  await app.user.type(await within(form).findByLabelText('Amount'), '25');
  await app.user.click(within(form).getByRole('combobox', { name: 'To' }));
  await app.user.click(await screen.findByRole('option', { name: /Savings/ }));
  await app.user.click(within(form).getByRole('button', { name: 'Save' }));
}

const AMOUNTS = 'SELECT amount FROM entries';
const BOTH_HALVES = [{ amount: 2500 }, { amount: 2500 }];

describe('saving while the count is held (R13)', () => {
  it('stores a new Transfer with the count held, though none is started for it', async () => {
    const app = openCounting('/entries/new?mode=transfer&from=default', TWO_ACCOUNTS);
    const form = await screen.findByRole('dialog', { name: 'New entry' });

    await saveTransfer(app, form);

    await closed();
    expect(await app.query(AMOUNTS)).toEqual(BOTH_HALVES);
  });

  const filing = q3({ filedFigures: [figure(5000, 0)] });
  const savings = account('sav', 'Savings');

  it('stores a new Tax settlement from the Tax page; no count is started for it', async () => {
    const app = openCounting(PAGE, taxSeed(savings, filing));
    await app.user.click(await screen.findByRole('button', { name: /^Record payment/ }));
    const form = await screen.findByRole('dialog');
    await within(form).findByLabelText('Amount');

    await app.user.click(within(form).getByRole('button', { name: 'Save' }));

    await closed();
    expect(await app.query('SELECT kind, amount, tax_filing_id FROM entries')).toEqual([
      { kind: 'tax-settlement', amount: 5000, tax_filing_id: 'q3' },
    ]);
  });

  it('stores a changed Tax settlement in the Entry form; no count is started for it', async () => {
    const stored = settled(12000, { id: 'tax-1' as never });
    const app = openCounting('/entries/tax-1', taxSeed(savings, filing, ...entrySeed([stored])));
    const form = await screen.findByRole('dialog', { name: 'Edit entry' });
    const amount = await within(form).findByLabelText('Amount');
    await app.user.clear(amount);
    await app.user.type(amount, '130');

    await app.user.click(within(form).getByRole('button', { name: 'Save' }));

    await closed();
    expect(await app.query('SELECT kind, amount FROM entries')).toEqual([
      { kind: 'tax-settlement', amount: 13000 },
    ]);
  });
});
