import { act } from '@testing-library/react';
import { expect, it } from 'vitest';

import { LOAN } from './loan-action-setup';
import { type LoanApp, openLoanApp, paid } from './undo-loan-setup';

/** A Loan of 1,000.00; payments of 600.00 were each deleted alone. */
async function paymentsInBin(...ids: string[]) {
  const app = await openLoanApp([]);
  for (const id of ids) {
    const row = paid(id, 60000);
    await app.add(row);
    await app.removeAs(`g-${id}`, row);
  }
  return app;
}

/** Storage refuses these presses, so the Save Tracker keeps each; then it writes them in order. */
async function keptThenSaved(app: LoanApp, ...presses: (() => Promise<unknown>)[]) {
  const works = app.storage.transaction.bind(app.storage);
  app.storage.transaction = () => Promise.reject(new Error('disk full'));
  for (const press of presses) await expect(press()).rejects.toThrow('Not saved yet');
  app.storage.transaction = works;
  await act(() => app.tracker.flush());
}

const deleteLoan = (app: LoanApp) =>
  act(() => app.hooks.current.deleteLoan.mutateAsync({ loanId: LOAN }));

it('one kept Restore still lands', async () => {
  const app = await paymentsInBin('p1');
  await keptThenSaved(app, () => app.restoreOne('p1'));
  expect(await app.entries()).toEqual(['p1', 'start']);
  expect(await app.bin()).toEqual([]);
});

it('two kept "Restore both" do not pay too much', async () => {
  const app = await paymentsInBin('p1', 'p2');
  await deleteLoan(app);
  await keptThenSaved(
    app,
    () => app.restoreBoth('loan', 'p1'),
    () => app.restoreBoth('loan', 'p2'),
  );
  expect(await app.entries()).toEqual(['p1', 'start']);
  expect(await app.bin()).toEqual(['p2']);
});

it('two kept single Restores do not pay too much', async () => {
  const app = await paymentsInBin('p1', 'p2');
  await keptThenSaved(
    app,
    () => app.restoreOne('p1'),
    () => app.restoreOne('p2'),
  );
  expect(await app.entries()).toEqual(['p1', 'start']);
  expect(await app.bin()).toEqual(['p2']);
});

it('a kept Restore of a payment does not land after the kept delete of its Loan', async () => {
  const app = await paymentsInBin('p1');
  await keptThenSaved(
    app,
    () => deleteLoan(app),
    () => app.restoreOne('p1'),
  );
  expect(await app.entries()).toEqual([]);
  expect(await app.bin()).toEqual([LOAN, 'p1']);
});

it('six kept Restores that all fit on one Loan all land', async () => {
  const app = await openLoanApp([]);
  const ids = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'];
  for (const id of ids) {
    const row = paid(id, 10000);
    await app.add(row);
    await app.removeAs(`g-${id}`, row);
  }
  await keptThenSaved(app, ...ids.map((id) => () => app.restoreOne(id)));
  expect(await app.entries()).toEqual([...ids, 'start']);
  expect(await app.bin()).toEqual([]);
  expect(app.lateRestores.map(({ kind }) => kind)).toEqual(ids.map(() => 'settled'));
});

it('a kept Restore lands when the Loan changed in a harmless way meanwhile', async () => {
  const app = await paymentsInBin('p1');
  const works = app.storage.transaction.bind(app.storage);
  app.storage.transaction = () => Promise.reject(new Error('disk full'));
  await expect(app.restoreOne('p1')).rejects.toThrow('Not saved yet');
  app.storage.transaction = works;
  await works([{ sql: 'UPDATE loans SET updated_at = updated_at + 1' }]);
  await act(() => app.tracker.flush());
  expect(await app.entries()).toEqual(['p1', 'start']);
  expect(await app.bin()).toEqual([]);
});

it('a Restore whose answer was lost after storing is there once and tells no trouble', async () => {
  const app = await paymentsInBin('p1');
  const works = app.storage.transaction.bind(app.storage);
  app.storage.transaction = async (statements) => {
    await works(statements);
    throw new Error('answer lost');
  };
  await expect(app.restoreOne('p1')).rejects.toThrow('Not saved yet');
  app.storage.transaction = works;
  await act(() => app.tracker.flush());
  expect(await app.entries()).toEqual(['p1', 'start']);
  expect(await app.bin()).toEqual([]);
  expect(app.lateRestores).toMatchObject([{ kind: 'settled', result: { kind: 'restored' } }]);
});

it('a kept "Restore all" that finds nothing left names no entry that stayed', async () => {
  const app = await paymentsInBin();
  const rows = [paid('a', 60000), paid('b', 60000)];
  await app.add(...rows);
  await app.remove(...rows);
  const works = app.storage.transaction.bind(app.storage);
  app.storage.transaction = () => Promise.reject(new Error('disk full'));
  await expect(app.restoreAll()).rejects.toThrow('Not saved yet');
  app.storage.transaction = works;
  // Holds the write back; the items leave right after the check has still seen them.
  await works([{ sql: 'UPDATE loans SET updated_at = updated_at + 1' }]);
  const reads = app.storage.query.bind(app.storage);
  let emptied = false;
  app.storage.query = async (sql, params) => {
    const found = await reads<never>(sql, params);
    if (!emptied && sql.includes('SELECT 1 FROM json_each(?) k CROSS JOIN recently_deleted')) {
      emptied = true;
      await works([{ sql: 'DELETE FROM recently_deleted' }]);
    }
    return found;
  };
  await act(() => app.tracker.flush());
  expect(emptied).toBe(true);
  expect(app.lateRestores).toMatchObject([{ kind: 'settled', result: { kept: 0 } }]);
});

it('a kept "Restore all" brings back what still fits and tells the new count', async () => {
  const app = await paymentsInBin('p1');
  const rows = [paid('a', 40000), paid('b', 40000)];
  await app.add(...rows);
  await app.remove(...rows);
  await keptThenSaved(
    app,
    () => app.restoreOne('p1'),
    () => app.restoreAll(),
  );
  expect(await app.entries()).toHaveLength(3);
  expect(await app.bin()).toHaveLength(1);
  expect(app.lateRestores).toEqual([
    { kind: 'settled', result: { kind: 'restored' }, input: expect.anything() as unknown },
    { kind: 'settled', result: { restored: 1, kept: 1 }, input: 'g' },
  ]);
});
