/** Restore beside other links, and which row is read as the start (#710). */
import { type CivilDate, type LoanId, type MinorUnits, utcMillis } from '@/domain';
import { act } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { readLoanRows } from '../repositories/loan-rows-read';
import { createLoanStatements } from '../repositories/loan-writes-repository';
import { loanRow, testLoan } from '../testing/loan-fixture';
import { entrySeed } from '../testing/seeds';
import { openRestoreApp } from './store-financed-restore-setup';
import { financedLoan, START, STUDIO } from './store-financed-save-setup';

const LOAN = financedLoan().id;
const LATER = '2026-02-01' as CivilDate;
const more = entrySeed([
  loanRow('more', LOAN, 'loan-principal', 20000, {
    occurredOn: LATER,
    bookId: STUDIO,
    direction: 'inflow',
    createdAt: utcMillis(9_000_000_000_000),
  }),
]);

describe('Restore of a start row and its Loan, deleted one after the other', () => {
  const both = async () => {
    const app = await openRestoreApp();
    await app.remove(app.startId);
    const [start] = await app.bin();
    await app.removeLoan();
    const loan = (await app.bin()).find(({ item_type }) => item_type === 'loan');
    if (start === undefined || loan === undefined) throw new Error('not both in the bin');
    return { app, start: start.id, loan: loan.id };
  };

  it('"Restore both" asks once', async () => {
    const { app, start } = await both();
    const restore = () => act(() => app.result.current.withLoan.mutateAsync(start));
    expect(await app.asks(restore)).toBe(1);
    expect(await app.bin()).toEqual([]);
  });

  it('the Loan alone does not ask, and its start row then asks', async () => {
    const { app, start, loan } = await both();
    expect(await app.asks(() => app.restoreItem(loan))).toBe(0);
    expect(await app.asks(() => app.restoreItem(start))).toBe(1);
    expect(await app.bin()).toEqual([]);
  });
});

it('does not ask for an ordinary Loan of the filed period', async () => {
  const app = await openRestoreApp();
  const plain = testLoan({ id: 'plain' as LoanId, name: 'Plain', bookId: STUDIO });
  await app.write(createLoanStatements(plain, START, () => 'plain-row' as never, utcMillis(1)));
  const loan = app.result.current.loan;
  expect(await app.asks(() => act(() => loan.mutateAsync({ loanId: plain.id })))).toBe(0);
  expect(await app.bin()).toHaveLength(1);
  expect(await app.asks(app.restoreItem)).toBe(0);
  expect(await app.bin()).toEqual([]);
});

describe('The row read as the start', () => {
  it('is the only row, and there is no later one', async () => {
    const app = await openRestoreApp();
    const rows = await readLoanRows(app.client, LOAN);
    expect(rows).toMatchObject({ first: { id: app.startId }, moreOn: null });
  });

  it('is the "Borrow more" row once the start is deleted', async () => {
    const app = await openRestoreApp();
    await app.write(more);
    expect((await readLoanRows(app.client, LOAN)).moreOn).toBe(LATER);
    await app.remove(app.startId);
    const rows = await readLoanRows(app.client, LOAN);
    expect(rows).toMatchObject({ first: { id: 'more', occurredOn: LATER }, moreOn: null });
  });

  it.each([[[]], [more]])('is none when the start cannot be read', async (added) => {
    const app = await openRestoreApp();
    await app.write([
      ...added,
      { sql: `UPDATE entries SET amount = 1.5 WHERE id = ?`, params: [app.startId] },
    ]);
    expect(await readLoanRows(app.client, LOAN)).toMatchObject({ first: null, moreOn: null });
  });
});

it('brings an untaxed start row back before a later "Borrow more" as well', async () => {
  const app = await openRestoreApp();
  const plain = testLoan({
    id: 'plain' as LoanId,
    name: 'Plain',
    direction: 'borrowed',
    principal: 50000 as MinorUnits,
    accountId: null,
  });
  await app.write([
    ...createLoanStatements(plain, START, () => 'plain-row' as never, utcMillis(1)),
    ...entrySeed([
      loanRow('plain-more', plain.id, 'loan-principal', 20000, {
        occurredOn: LATER,
        direction: 'inflow',
      }),
    ]),
  ]);
  await app.remove('plain-row');
  expect(await app.restoreItem()).toEqual({ kind: 'restored' });
  expect(await app.bin()).toEqual([]);
});
