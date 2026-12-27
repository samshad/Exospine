/** The Tax part of the Loan form and its Save: a filed return, a refusal, a lost answer (#710). */
import type { Statement } from '@/db';
import { fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { openLoanTax, SEED, storedTax, till } from './helpers/loan-tax-app';
import { startClock } from './helpers/schedule-app';
import { taxFiling } from './helpers/tax-filing-seed';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const TITLE = 'Change a filed return?';
const IN_Q3 = { sql: "UPDATE entries SET occurred_on = '2026-08-10'", params: [] };
const AT_RATE = {
  sql: "UPDATE entries SET tax_rate = 15000, tax_label = 'HST', tax_is_manual = 0",
  params: [],
};
const filed = (...more: Statement[]) =>
  openLoanTax([...SEED, ...till(), storedTax(500), IN_Q3, taxFiling('q3'), ...more]);
type App = Awaited<ReturnType<typeof filed>>;

const CHANGES: readonly [string, (app: App) => Promise<void>, object][] = [
  ['the tax', (app) => app.type('Tax Amount', '12'), { tax_amount: 1200 }],
  ['the Principal, under a rate', (app) => app.type('Loan amount', '2000'), { amount: 200000 }],
  [
    'the Start date out of the period',
    async (app) => {
      await app.press('More options');
      const start = within(app.editor().getByRole('group', { name: 'Start date' }));
      fireEvent.change(start.getByLabelText('Pick a date'), { target: { value: '2026-11-02' } });
    },
    { occurred_on: '2026-11-02' },
  ],
  ['a choice that takes no tax', (app) => app.press('Lent', 'radio'), { tax_amount: null }],
];

describe('a Save that changes a filed return', () => {
  it.each(CHANGES)('asks first; "Go back" keeps what was typed (%s)', async (name, change, row) => {
    const app = await filed(...(name.endsWith('rate') ? [AT_RATE] : []));
    await change(app);
    if (name === 'a choice that takes no tax') await app.press('Gifts back');
    await app.save();
    const asked = await screen.findByRole('dialog', { name: TITLE });
    await app.user.click(within(asked).getByRole('button', { name: 'Go back' }));
    await app.settle();
    expect(screen.getByRole('dialog', { name: 'Edit loan' })).toBeTruthy();
    expect(await app.start()).toMatchObject({ tax_amount: 500, amount: 115000 });
    await app.save();
    await app.user.click(await screen.findByRole('button', { name: 'Save anyway' }));
    await app.settle();
    expect(await app.start()).toMatchObject(row);
  });
});

describe('a taxed Save that does not go through at once', () => {
  async function typed() {
    const app = await openLoanTax([...SEED, ...till(), storedTax(500)]);
    await app.type('Tax Amount', '12');
    return app;
  }

  it('keeps the typed tax when refused, and stores it once on a retry', async () => {
    const app = await typed();
    app.refuse();
    await app.save();
    expect(app.taxField('Tax Amount').value).toBe('12');
    expect(await app.start()).toMatchObject({ tax_amount: 500 });
    await app.mend();
    expect(await app.start()).toMatchObject({ tax_amount: 1200 });
    expect(await app.query("SELECT id FROM entries WHERE kind = 'loan-principal'")).toHaveLength(1);
  });

  it('stores it once when the answer is lost', async () => {
    const app = await typed();
    app.loseAnswer();
    await app.save();
    await app.retry();
    expect(await app.start()).toMatchObject({ tax_amount: 1200 });
    expect(await app.query("SELECT id FROM entries WHERE kind = 'loan-principal'")).toHaveLength(1);
  });

  it('leaves a tax changed in another tab alone when only the name was typed', async () => {
    const app = await openLoanTax([...SEED, ...till(), storedTax(500)]);
    await app.type('Loan name', 'Register');
    await app.meanwhile([
      { sql: 'UPDATE entries SET tax_amount = 700, updated_at = updated_at + 1', params: [] },
    ]);
    await app.save();
    expect(await app.start()).toMatchObject({ tax_amount: 700 });
  });

  it('leaves it alone too when the tax was typed back to what it was', async () => {
    const app = await typed();
    await app.type('Tax Amount', '5.00');
    await app.type('Loan name', 'Register');
    await app.meanwhile([
      { sql: 'UPDATE entries SET tax_amount = 700, updated_at = updated_at + 1', params: [] },
    ]);
    await app.save();
    expect(await app.start()).toMatchObject({ tax_amount: 700 });
    expect(await app.query('SELECT name FROM loans')).toEqual([{ name: 'Register' }]);
  });

  it('stores the tax typed here over one changed in another tab, as every field typed here', async () => {
    const app = await typed();
    await app.type('Loan name', 'Register');
    await app.meanwhile([
      { sql: 'UPDATE entries SET tax_amount = 700, updated_at = updated_at + 1', params: [] },
      { sql: "UPDATE loans SET name = 'Drawer', updated_at = updated_at + 1", params: [] },
    ]);
    await app.save();
    expect(await app.start()).toMatchObject({ tax_amount: 1200 });
    expect(await app.query('SELECT name FROM loans')).toEqual([{ name: 'Register' }]);
  });
});
