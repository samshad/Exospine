/** Saves of the Loan form that reach into a filed return, wait, or change only the amount (#710). */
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
const CHECK = 'Check the tax. The amount changed.';
const PRINCIPALS = "SELECT id FROM entries WHERE kind = 'loan-principal'";
type App = Awaited<ReturnType<typeof openLoanTax>>;

const pickStart = async (app: App, value: string) => {
  await app.press('More options');
  const start = within(app.editor().getByRole('group', { name: 'Start date' }));
  fireEvent.change(start.getByLabelText('Pick a date'), { target: { value } });
};

const answer = async (app: App, label: string) => {
  const asked = await screen.findByRole('dialog', { name: TITLE });
  await app.user.click(within(asked).getByRole('button', { name: label }));
  await app.settle();
};

describe('a Save that puts tax into a filed period', () => {
  it('asks for a new Loan, keeps all on "Go back" and stores it once', async () => {
    const app = await openLoanTax([...SEED, taxFiling('q3')], '/plan/loans/new', 'New loan');
    await app.type('Loan name', 'Till');
    await app.type('Loan amount', '1150');
    await app.press('Borrowed', 'radio');
    await app.press(/^Straight to a purchase/, 'radio');
    await app.pickBook(/Shop/);
    await app.press('Shopping');
    await app.press(/^HST/);
    await pickStart(app, '2026-08-10');
    await app.save();
    await answer(app, 'Go back');
    expect(await app.query('SELECT id FROM loans')).toEqual([]);
    expect(app.editor().getByLabelText<HTMLInputElement>('Loan name').value).toBe('Till');
    await app.save();
    await answer(app, 'Save anyway');
    expect(await app.start()).toMatchObject({ tax_amount: 15000, occurred_on: '2026-08-10' });
    expect(await app.query(PRINCIPALS)).toHaveLength(1);
  });

  it('asks when the Start date moves into it', async () => {
    const outside = { sql: "UPDATE entries SET occurred_on = '2026-11-02'", params: [] };
    const app = await openLoanTax([...SEED, ...till(), storedTax(500), outside, taxFiling('q3')]);
    await pickStart(app, '2026-08-10');
    await app.save();
    await answer(app, 'Go back');
    expect(await app.start()).toMatchObject({ occurred_on: '2026-11-02' });
    await app.save();
    await answer(app, 'Save anyway');
    expect(await app.start()).toMatchObject({ occurred_on: '2026-08-10', tax_amount: 500 });
  });
});

describe('a Save held waiting', () => {
  it('writes nothing until it goes through, then the typed tax once', async () => {
    const app = await openLoanTax([...SEED, ...till(), storedTax(500)]);
    await app.type('Tax Amount', '12');
    const release = app.hold();
    await app.save();
    expect(await app.start()).toMatchObject({ tax_amount: 500 });
    release();
    await app.settle();
    await app.retry();
    expect(await app.start()).toMatchObject({ amount: 115000, tax_amount: 1200 });
    expect(await app.query(PRINCIPALS)).toHaveLength(1);
  });
});

describe('a new Principal beside a typed tax', () => {
  it('asks nothing about a filed return, whose figures hold the tax alone', async () => {
    const inQ3 = { sql: "UPDATE entries SET occurred_on = '2026-08-10'", params: [] };
    const app = await openLoanTax([...SEED, ...till(), storedTax(15000), inQ3, taxFiling('q3')]);
    await app.type('Loan amount', '2300');
    await app.save();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await app.start()).toMatchObject({ amount: 230000, tax_amount: 15000 });
  });

  it('says to check a stored typed tax', async () => {
    const app = await openLoanTax([...SEED, ...till(), storedTax(500)]);
    expect(app.editor().queryByText(CHECK)).toBeNull();
    await app.type('Loan amount', '2000');
    expect(app.editor().getByText(CHECK)).toBeTruthy();
  });

  it('says so for a tax typed in this session, until the tax is typed again', async () => {
    const app = await openLoanTax([...SEED, ...till(), storedTax(500)]);
    await app.type('Tax Amount', '12');
    expect(app.editor().queryByText(CHECK)).toBeNull();
    await app.type('Loan amount', '2000');
    expect(app.editor().getByText(CHECK)).toBeTruthy();
    await app.type('Tax Amount', '20');
    expect(app.editor().queryByText(CHECK)).toBeNull();
  });
});

describe('a tax that is no longer what its rate gives', () => {
  /** As an older app leaves it: 5.00 beside a 15% rate. */
  const OFF_RATE: Statement = {
    sql: "UPDATE entries SET tax_rate = 15000, tax_label = 'HST', tax_amount = 500",
    params: [],
  };

  it('is saved as the form showed it when it was typed back to what it was', async () => {
    const app = await openLoanTax([...SEED, ...till(), OFF_RATE]);
    await app.type('HST Amount', '5.00');
    await app.type('Loan amount', '2000');
    expect(app.taxField().value).toBe('5.00');
    await app.save();
    expect(await app.start()).toMatchObject({ amount: 200000, tax_amount: 500 });
  });
});

describe('a tax left on a Loan that takes none', () => {
  // The rows carry the name but not the Source, so that save writes the start row for its tax only.
  it.each([
    ['Loan name', 'name'],
    ['Source', 'source'],
  ])('does not stand in the way of a new %s', async (label, column) => {
    const lent = { sql: "UPDATE loans SET direction = 'lent'", params: [] };
    const app = await openLoanTax([...SEED, ...till(), storedTax(500), lent]);
    await app.type(label, 'Register');
    await app.save();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(await app.query(`SELECT ${column} FROM loans`)).toEqual([{ [column]: 'Register' }]);
    expect(await app.start()).toMatchObject({ tax_amount: null });
  });
});
