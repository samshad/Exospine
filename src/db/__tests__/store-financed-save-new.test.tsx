import { act } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { byHand, financedLoan, openSaveApp } from './store-financed-save-setup';

type App = Awaited<ReturnType<typeof openSaveApp>>;

/** Every Loan and every Principal row in the storage. */
async function made({ client }: App) {
  const loans = await client.query<{ n: number }>('SELECT COUNT(*) AS n FROM loans');
  const rows = await client.query(`SELECT tax_amount FROM entries WHERE kind = 'loan-principal'`);
  return [loans[0]?.n, rows];
}

const ONCE = (tax: number) => [1, [{ tax_amount: tax }]];

const press = (app: App, tax = 15000) =>
  expect(app.create(financedLoan(), byHand(tax))).rejects.toThrow('Not saved yet');

const retry = (app: App) => act(() => app.tracker.flush());

describe('a new Loan with tax that is held back (#710)', () => {
  it('is made once when the storage recovers', async () => {
    const app = await openSaveApp();
    app.disk.failing = true;
    await press(app);
    expect(await made(app)).toEqual([0, []]);
    app.disk.failing = false;
    await retry(app);
    await retry(app);
    expect(await made(app)).toEqual(ONCE(15000));
    expect(app.tracker.getState().unsavedCount).toBe(0);
  });

  it('is made once when the answer is lost', async () => {
    const app = await openSaveApp();
    app.disk.loseAnswer = true;
    await press(app);
    // The tracker still counts it as unsaved: its batch cannot land twice.
    expect(await made(app)).toEqual(ONCE(15000));
  });

  it('is made once, with the last tax, when pressed again while held', async () => {
    const app = await openSaveApp();
    app.disk.failing = true;
    await press(app);
    await press(app, 12000);
    app.disk.failing = false;
    await retry(app);
    expect(await made(app)).toEqual(ONCE(12000));
    expect(app.tracker.getState().unsavedCount).toBe(0);
  });

  it('is not made twice by a press after the answer was lost', async () => {
    const app = await openSaveApp();
    app.disk.loseAnswer = true;
    await press(app);
    await press(app, 12000);
    await retry(app);
    expect(await made(app)).toEqual(ONCE(15000));
  });
});
