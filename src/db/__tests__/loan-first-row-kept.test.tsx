/** An edit while the start row is deleted that is held back is stored once (#710). */
import { type CivilDate, type MinorUnits, utcMillis } from '@/domain';
import { act } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { loanRow } from '../testing/loan-fixture';
import { entrySeed } from '../testing/seeds';
import { financedLoan, openSaveApp, STUDIO } from './store-financed-save-setup';

const MARCH_1 = '2026-03-01' as CivilDate;

/** A Loan of 1,150.00 whose start is deleted: "Borrow more" of 200.00 is first. */
async function borrowMoreIsFirst() {
  const app = await openSaveApp();
  await app.create(financedLoan());
  await app.write([
    ...entrySeed([
      loanRow('more', financedLoan().id, 'loan-principal', 20000, {
        bookId: STUDIO,
        occurredOn: MARCH_1,
        direction: 'inflow',
        createdAt: utcMillis(9_000_000_000_000),
      }),
    ]),
    { sql: `DELETE FROM entries WHERE kind = 'loan-principal' AND id <> 'more'`, params: [] },
  ]);
  app.disk.writes = 0;
  return app;
}

type App = Awaited<ReturnType<typeof borrowMoreIsFirst>>;

const stored = async (app: App) => ({
  loan: await app.client.query(`SELECT name, principal, updated_at FROM loans`),
  rows: await app.client.query(`SELECT id, amount, occurred_on, updated_at FROM entries`),
});

/** What the form sends: the first row's amount and id, with a name or a new amount. */
const press = (app: App, name: string, amount: number) =>
  app.save(financedLoan({ name, principal: amount as MinorUnits }), undefined, MARCH_1, 'more');

const EDITS = [['a new name', 'Till', 20000, 115000]] as const;

describe('a new amount while the start row is deleted', () => {
  it('is refused and nothing is written', async () => {
    const app = await borrowMoreIsFirst();
    const before = await stored(app);
    expect(await press(app, 'Equipment', 25000)).toEqual({
      kind: 'refused',
      refusal: { reason: 'start-row-gone' },
    });
    expect(await stored(app)).toEqual(before);
    expect(app.disk.writes).toBe(0);
  });
});

describe.each(EDITS)('%s while the start row is deleted', (_, name, amount, principal) => {
  const expected = {
    loan: [{ name, principal }],
    rows: [{ id: 'more', amount, occurred_on: MARCH_1 }],
  };

  it('is written once when the storage recovers, also after a second press', async () => {
    const app = await borrowMoreIsFirst();
    app.disk.failing = true;
    await expect(press(app, name, amount)).rejects.toThrow('Not saved yet');
    await expect(press(app, name, amount)).rejects.toThrow('Not saved yet');
    app.disk.failing = false;
    await act(() => app.tracker.flush());
    expect(await stored(app)).toMatchObject(expected);
    expect(app.late).toContainEqual({ kind: 'saved' });
    expect(app.tracker.getState().unsavedCount).toBe(0);
    expect(app.disk.writes).toBe(1);
  });

  it('is written once when the answer is lost', async () => {
    const app = await borrowMoreIsFirst();
    app.disk.loseAnswer = true;
    await expect(press(app, name, amount)).rejects.toThrow('Not saved yet');
    const landed = await stored(app);
    expect(landed).toMatchObject(expected);
    await act(() => app.tracker.flush());
    expect(await stored(app)).toEqual(landed);
    expect(app.late).toEqual([{ kind: 'saved' }]);
  });
});
