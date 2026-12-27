import { entrySeed, testAccount, testTransfer, accountStatement } from '@/db/testing';
import type { AccountId, CivilDate, Entry, MinorUnits, TaxRate } from '@/domain';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { closed, editor, openSchedule, startClock, type User } from './helpers/schedule-app';
import { BUSINESS_SEED, GST, HST, sale, TAX_ON } from './helpers/tax-entry-seed';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const day = (value: string) => value as CivilDate;
const MONTHLY = {
  status: 'scheduled',
  occurredOn: day('2026-12-10'),
  dueOn: day('2026-12-10'),
  scheduleKind: 'repeating',
  repeatEvery: 1,
  repeatUnit: 'monthly',
  seriesId: 's1',
  seriesOn: day('2026-12-10'),
} as const;

/** A monthly Shop bill of 114.00 with 14% HST inside: 14.00. */
const bill = (over: Partial<Entry> = {}) =>
  sale('b1', {
    ...MONTHLY,
    direction: 'outflow',
    categoryId: 'cat-groceries' as Entry['categoryId'] & string,
    amount: 11_400 as MinorUnits,
    taxRateId: 'hst',
    taxLabel: 'HST',
    taxRate: 14_000 as TaxRate,
    taxAmount: 1_400 as MinorUnits,
    ...over,
  });

const tax = (amount: number, taxAmount: number, over: Record<string, unknown> = {}) => ({
  amount,
  tax_rate_id: 'hst',
  tax_rate: 14_000,
  tax_amount: taxAmount,
  tax_is_manual: 0,
  ...over,
});

async function openBill(row: Entry = bill()) {
  const seed = [TAX_ON, ...BUSINESS_SEED, HST, GST, ...entrySeed([row])];
  const app = openSchedule('/entries/b1', seed);
  const dialog = await editor('Edit entry');
  await within(dialog).findByRole('button', { name: 'Edit HST' });
  const stored = async () =>
    (await app.query('SELECT * FROM entries ORDER BY created_at, occurred_on, id')).map((one) => ({
      ...(one as Record<string, unknown>),
      updated_at: 0,
    }));
  return { ...app, dialog, stored };
}

const press = (dialog: HTMLElement, name: string) => within(dialog).getByRole('button', { name });
const refill = async (user: User, field: HTMLElement, text: string) => {
  await user.clear(field);
  await user.type(field, text);
};
const newAmount = (user: User, dialog: HTMLElement) =>
  refill(user, within(dialog).getByLabelText('Amount'), '228');

async function answer(user: User, choice: 'Only this one' | 'From now on') {
  const ask = await screen.findByRole('dialog', { name: 'Use 228.00 for later ones too?' });
  await user.click(within(ask).getByRole('button', { name: choice }));
  await closed('Edit entry');
}

describe('a taxed bill paid with another amount', () => {
  it.each([
    ['Only this one', tax(11_400, 1_400)],
    ['From now on', tax(22_800, 2_800)],
  ] as const)('%s: the paid row, the next one, and Undo', async (choice, next) => {
    const { user, dialog, stored } = await openBill();
    const [before] = await stored();
    await newAmount(user, dialog);
    await user.click(press(dialog, 'Mark paid'));
    await answer(user, choice);
    expect(await stored()).toMatchObject([
      { ...tax(22_800, 2_800), status: 'posted' },
      { ...next, status: 'scheduled', due_on: '2027-01-10' },
    ]);
    await user.click(await screen.findByRole('button', { name: 'Undo' }));
    await vi.waitFor(async () => {
      expect(await stored()).toEqual([before]);
    });
  });

  it('keeps a Tax picked together with the new amount', async () => {
    const { user, dialog, stored } = await openBill();
    await newAmount(user, dialog);
    await user.click(press(dialog, 'GST 5%'));
    await user.click(press(dialog, 'Mark paid'));
    await answer(user, 'Only this one');
    expect(await stored()).toMatchObject([
      { ...tax(22_800, 1_086), tax_rate_id: 'gst', tax_rate: 5_000 },
      tax(11_400, 1_400),
    ]);
  });

  it('keeps a tax typed by hand together with the new amount', async () => {
    const { user, dialog, stored } = await openBill();
    await newAmount(user, dialog);
    await user.click(press(dialog, 'Edit HST'));
    await refill(user, within(dialog).getByLabelText('HST Amount'), '27.50');
    await user.click(press(dialog, 'Mark paid'));
    await answer(user, 'From now on');
    const typed = tax(22_800, 2_750, { tax_is_manual: 1 });
    expect(await stored()).toMatchObject([typed, typed]);
  });

  it('Skip after an edited amount changes neither amount nor tax', async () => {
    const { user, dialog, stored } = await openBill();
    await newAmount(user, dialog);
    await user.click(press(dialog, 'Skip'));
    await closed('Edit entry');
    expect(await stored()).toMatchObject([
      { ...tax(11_400, 1_400), status: 'skipped' },
      { ...tax(11_400, 1_400), status: 'scheduled' },
    ]);
  });
});

describe('a Transfer paid with another amount', () => {
  it.each([
    ['Only this one', 1_200],
    ['From now on', 22_800],
  ] as const)('%s: both halves and the next pair', async (choice, next) => {
    const chq = accountStatement(testAccount({ id: 'chq' as AccountId, name: 'Chequing' }));
    const pair = testTransfer('tg', 'default' as AccountId, 'chq' as AccountId, MONTHLY);
    const app = openSchedule('/entries/tg-in', [chq, ...entrySeed(pair)]);
    const dialog = await screen.findByRole('dialog');
    await within(dialog).findByLabelText('Amount');
    await newAmount(app.user, dialog);
    await app.user.click(press(dialog, 'Mark paid'));
    const ask = await screen.findByRole('dialog', { name: 'Use 228.00 for later ones too?' });
    await app.user.click(within(ask).getByRole('button', { name: choice }));
    await vi.waitFor(async () => {
      expect(await app.rows()).toMatchObject([
        { status: 'posted', amount: 22_800, tax_amount: null },
        { status: 'posted', amount: 22_800, tax_amount: null },
        { status: 'scheduled', amount: next, due_on: '2027-01-10' },
        { status: 'scheduled', amount: next, due_on: '2027-01-10' },
      ]);
    });
  });
});
