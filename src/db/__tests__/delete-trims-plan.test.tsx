/** A deleted "lend more" row takes its part of the payment plan along (#663, L177). */
import { loanFault, type Entry } from '@/domain';
import { act } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { getLoan } from '../repositories/loans-repository';
import { listUnusedLoanEntries } from '../repositories/loan-delete-repository';
import { loanRow } from '../testing/loan-fixture';
import { LOAN } from './loan-action-setup';
import { LOAN_2, ON_ACCOUNT, respread, secondLoan, wait, waitingRows } from './undo-close-setup';
import { lent, type LoanApp, openLoanApp, paid } from './undo-loan-setup';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2026-12-19T12:00:00Z') });
});
afterEach(() => {
  vi.useRealTimers();
});

const more = lent('more', 50000);
const forgiven = loanRow('forgiven', LOAN, 'loan-forgiveness', 10000);

const single = (app: LoanApp, ...entries: Entry[]) => {
  wait();
  return act(async () => {
    for (const entry of entries) {
      await app.hooks.current.deleteEntry.mutateAsync({ entry, categoryName: null });
    }
  });
};
const bulk = (app: LoanApp, ...entries: Entry[]) => {
  wait();
  const rows = entries.map((entry) => ({ entry, accountName: null, categoryName: null }));
  return act(async () => {
    await app.hooks.current.bulkDelete.mutateAsync({ rows });
  });
};
const BOTH = [
  ['the single delete', single],
  ['the bulk delete', bulk],
] as const;

const sumOf = (rows: readonly Entry[]) => rows.reduce((sum, row) => sum + row.amount, 0);
/** 1,000.00 and 500.00 lent, 4 Installments of 375.00. */
const planOf1500 = async (...rows: Entry[]) => {
  const app = await openLoanApp([more, ...rows], ON_ACCOUNT);
  await respread(app);
  return app;
};

describe.each(BOTH)('%s of a "lend more" row', (_, remove) => {
  it('leaves no more waiting than is left', async () => {
    const app = await planOf1500();
    const old = await waitingRows(app);
    expect(old.map((row) => row.amount)).toEqual([37500, 37500, 37500, 37500]);
    await remove(app, more);
    const now = Date.now();
    expect(await waitingRows(app)).toEqual([
      old[0],
      old[1],
      { ...old[2], amount: 25000, updatedAt: now },
    ]);
    expect((await getLoan(app.storage, LOAN))?.remaining).toBe(100000);
    expect(await app.bin()).toEqual(['more']);
    const markers = await app.storage.query(
      `SELECT row_id FROM delete_markers WHERE id LIKE 'loan-plan:%' AND row_id = '${String(old[3]?.id)}'`,
    );
    expect(markers).toHaveLength(1);
  });

  it('never trims an Installment that changed since the read, and still deletes the row', async () => {
    const app = await planOf1500();
    const old = await waitingRows(app);
    const works = app.storage.transaction.bind(app.storage);
    // Another tab saves the last Installment just before the delete is written.
    app.storage.transaction = async (statements) => {
      app.storage.transaction = works;
      await works([
        {
          sql: 'UPDATE entries SET amount = 40000, updated_at = updated_at + 1 WHERE id = ?',
          params: [old[3]?.id ?? null],
        },
      ]);
      await works(statements);
    };
    await remove(app, more);
    expect(await app.bin()).toEqual(['more']);
    expect(await app.entries()).not.toContain('more');
    const [first, second, third, last] = old;
    expect(await waitingRows(app)).toEqual([
      first,
      second,
      { ...third, amount: 25000, updatedAt: Date.now() },
      { ...last, amount: 40000, updatedAt: Number(last?.updatedAt) + 1 },
    ]);
  });

  it('takes only its own part from a Loan with two plans, which can still be repaired', async () => {
    const app = await planOf1500();
    const extra = (await waitingRows(app)).map((row, index) => ({
      ...row,
      id: `extra-${String(index)}` as Entry['id'],
      createdAt: 1 as Entry['createdAt'],
    }));
    await app.add(...extra);
    await remove(app, more);
    expect(sumOf(await waitingRows(app))).toBe(250000);
    const stored = await getLoan(app.storage, LOAN);
    const rows = await listUnusedLoanEntries(app.storage, LOAN);
    expect(stored && loanFault(stored.loan, rows)?.kind).toBe('doubled');
  });

  it('changes no Installment for a payment or a forgiveness', async () => {
    const payment = paid('payment', 10000);
    const app = await planOf1500(payment, forgiven);
    const old = await waitingRows(app);
    await remove(app, payment, forgiven);
    expect((await app.bin()).sort()).toEqual(['forgiven', 'payment']);
    expect(await waitingRows(app)).toEqual(old);
  });
});

describe('a chosen waiting Installment', () => {
  it('goes alone by the single delete', async () => {
    const app = await planOf1500();
    const old = await waitingRows(app);
    await single(app, ...old.slice(0, 1));
    expect(await waitingRows(app)).toEqual(old.slice(1));
  });

  it('stays by the bulk delete, which still takes the other rows (#384)', async () => {
    const payment = paid('payment', 10000);
    const app = await planOf1500(payment);
    const old = await waitingRows(app);
    await bulk(app, payment, ...old.slice(0, 1));
    expect(await app.bin()).toEqual(['payment']);
    expect(await waitingRows(app)).toEqual(old);
  });
});

describe('a bulk delete', () => {
  it('trims the plan for a "lend more" row and keeps a chosen Installment (#384)', async () => {
    const app = await planOf1500();
    const old = await waitingRows(app);
    await bulk(app, more, ...old.slice(0, 1));
    expect(await app.bin()).toEqual(['more']);
    expect(await waitingRows(app)).toEqual([
      old[0],
      old[1],
      { ...old[2], amount: 25000, updatedAt: Date.now() },
    ]);
  });

  it('counts each Loan for itself', async () => {
    const app = await planOf1500();
    await secondLoan(app);
    const second = (await waitingRows(app)).filter((row) => row.loanId === LOAN_2);
    const more2 = loanRow('more-2', LOAN_2, 'loan-principal', 20000);
    await app.add(more2);
    await bulk(app, more, more2);
    const after = await waitingRows(app);
    expect(sumOf(after.filter((row) => row.loanId === LOAN))).toBe(100000);
    expect(after.filter((row) => row.loanId === LOAN_2)).toEqual(second);
  });
});
