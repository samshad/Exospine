/** "Make it a tax payment" (#706): when the Entry editor offers it, and from press to Undo. */
import { categorySeed, entrySeed, testCategory, testEntry } from '@/db/testing';
import type { BookId, CategoryId, CivilDate, Entry, EntryId, MinorUnits } from '@/domain';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { openKeptApp } from './helpers/kept-app';
import { ONBOARDED } from './helpers/render-app';
import { taxSeed } from './helpers/tax-entry-seed';
import { q3 } from './helpers/tax-filing-screen';
import { figure } from './helpers/tax-payment';

const taxEditor = vi.hoisted(() => vi.fn());
vi.mock('@/features/entries/hooks/use-tax-settlement-editor', async (importOriginal) => {
  const real = await importOriginal<{ useTaxSettlementEditor: (...args: unknown[]) => unknown }>();
  return {
    useTaxSettlementEditor: (...args: unknown[]) => {
      taxEditor();
      return real.useTaxSettlementEditor(...args);
    },
  };
});

beforeEach(() => {
  taxEditor.mockClear();
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => {
  vi.useRealTimers();
});

const BUTTON = { name: 'Make it a tax payment' };
const FOOD = 'food' as CategoryId;
const SHOP = 'shop' as BookId;
const HOME = 'home' as BookId;
const TAXED = { taxLabel: 'GST', taxAmount: 500 as MinorUnits };

const expense = (over: Partial<Entry> = {}) =>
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

async function open(entry: Entry, { filed = true, taxOff = false } = {}) {
  const seed = taxSeed(
    ...categorySeed([testCategory({ id: FOOD, name: 'Food', kind: 'expense' })]),
    ...(filed ? [q3({ filedFigures: [figure(12000, 0)] })] : []),
    ...entrySeed([entry]),
    ...(taxOff
      ? [
          {
            sql: "UPDATE synced_settings SET value = 'false' WHERE key = 'taxEnabled'",
            params: [],
          },
        ]
      : []),
  ).slice(ONBOARDED.length);
  const app = await openKeptApp('/entries/exp', seed);
  await screen.findByRole('dialog');
  await app.settle();
  const press = async (name: string) => {
    await app.user.click(within(top()).getByRole('button', { name }));
    await app.settle();
  };
  const kind = async () =>
    (await app.query<{ kind: string }>("SELECT kind FROM entries WHERE id = 'exp'", []))[0]?.kind;
  return { ...app, press, kind };
}

function top() {
  const last = screen.getAllByRole('dialog').at(-1);
  if (last === undefined) throw new Error('no dialog');
  return last;
}
const button = () => within(top()).queryByRole('button', BUTTON);

describe('the button "Make it a tax payment" (#706)', () => {
  it('is on a business expense, also with no period, which the window says', async () => {
    const app = await open(expense(), { filed: false });
    await app.press(BUTTON.name);
    const window = within(top());
    expect(window.getByText(/No filed tax period has tax to pay\./)).toBeVisible();
    expect(window.queryByRole('radio')).toBeNull();
    expect(window.queryByRole('button', { name: 'Save' })).toBeNull();
  });

  it('is on a Home expense with a period to pick', async () => {
    await open(expense({ bookId: HOME }));
    expect(button()).toBeEnabled();
  });

  it.each([
    ['a Home expense with no period', expense({ bookId: HOME }), { filed: false }],
    ['a Home expense with tax', expense({ bookId: HOME, ...TAXED }), {}],
    ['money in', expense({ direction: 'inflow' }), {}],
    ['tax switched off', expense(), { taxOff: true }],
  ])('is not on %s', async (_name, entry, options) => {
    await open(entry, options);
    expect(button()).toBeNull();
  });

  it('says on a business expense with tax what to do first', async () => {
    const app = await open(expense(TAXED));
    await app.press(BUTTON.name);
    const window = within(top());
    expect(window.getByText(/This entry has tax in it\. Set its tax to "No tax"/)).toBeVisible();
    expect(window.queryByRole('radio')).toBeNull();
    expect(window.queryByRole('button', { name: 'Save' })).toBeNull();
  });
});

describe('from the press to the toast (#706)', () => {
  it('saves a typed expense with the ticked period, and Undo brings it back', async () => {
    const app = await open(expense());
    await app.press(BUTTON.name);
    expect(screen.getByRole('radio')).toBeChecked();
    await app.press('Save');
    expect(await screen.findByText('Changed to a tax payment')).toBeVisible();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await app.kind()).toBe('tax-settlement');
    await app.user.click(screen.getByRole('button', { name: 'Undo' }));
    await app.settle();
    expect(await app.kind()).toBe('standard');
  });

  it('does not swap to the tax payment editor before it closes', async () => {
    const app = await open(expense());
    await app.press(BUTTON.name);
    await app.press('Save');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(taxEditor).not.toHaveBeenCalled();
  });

  it('asks for a period when none is ticked, and Cancel changes nothing', async () => {
    const app = await open(expense({ amount: 99000 as MinorUnits }));
    await app.press(BUTTON.name);
    expect(screen.getByRole('radio')).not.toBeChecked();
    await app.press('Save');
    expect(screen.getByRole('group', { name: 'Tax period' })).toHaveAccessibleDescription(
      'Choose a tax period',
    );
    await app.press('Cancel');
    expect(button()).toBeEnabled();
    expect(await app.kind()).toBe('standard');
  });

  it('asks about unsaved changes first', async () => {
    const app = await open(expense());
    await app.press('More options');
    await app.user.type(screen.getByLabelText('Note (optional)'), 'x');
    await app.press(BUTTON.name);
    expect(screen.getByText(/The tax payment is made from the saved entry\./)).toBeVisible();
    await app.user.click(screen.getByRole('button', { name: 'Discard and continue' }));
    expect(await screen.findByRole('radio')).toBeChecked();
  });

  it('keeps the window when the entry changed since', async () => {
    const app = await open(expense());
    await app.press(BUTTON.name);
    await app.meanwhile([
      { sql: "UPDATE entries SET updated_at = updated_at + 1 WHERE id = 'exp'", params: [] },
    ]);
    await app.press('Save');
    expect(
      await screen.findByText("Couldn't change it to a tax payment. The entry changed since."),
    ).toBeVisible();
    expect(screen.getByRole('radio')).toBeInTheDocument();
    expect(await app.kind()).toBe('standard');
  });
});
