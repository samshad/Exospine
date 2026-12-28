import { seedSaved } from '@/test/seed-saved';
import { type CivilDate, DEFAULT_ACCOUNT_ID } from '@/domain';
import { act } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { getLoan } from '../repositories/loans-repository';
import { testEntry } from '../testing/entry-fixture';
import { INSTALLMENTS, LOAN, waitingAmounts } from './loan-action-setup';
import { type LoanApp, openLoanApp, paid } from './undo-loan-setup';

const later = { status: 'scheduled', occurredOn: '2027-01-10' as CivilDate } as const;
const remaining = async (app: LoanApp) => (await getLoan(app.storage, LOAN))?.remaining;

describe('Undo on an archived Loan', () => {
  it('brings a payment back, so a Loan restored with its plan waits for what is left', async () => {
    const row = paid('old', 25000);
    const waiting = ['w1', 'w2', 'w3'].map((id) => paid(id, 25000, later));
    const app = await openLoanApp([row, ...waiting], INSTALLMENTS);
    await act(() => app.hooks.current.archive.mutateAsync(LOAN));
    await app.remove(row);
    expect(await remaining(app)).toBe(100000);
    await app.undo();
    expect(await app.entries()).toEqual(['old', 'start']);
    await act(() =>
      app.hooks.current.restoreLoan.mutateAsync({
        loanId: LOAN,
        firstOn: '2027-01-10' as CivilDate,
        withPlan: true,
      }),
    );
    expect(await remaining(app)).toBe(75000);
    expect(await waitingAmounts(app.storage)).toEqual([25000, 25000, 25000]);
  });
});

describe('a settled Loan with Installments still waiting, deleted with its last payment', () => {
  async function deletedTogether() {
    const last = paid('last', 25000);
    const waiting = [paid('w1', 25000, later), paid('w2', 25000, later)];
    const app = await openLoanApp([paid('first', 75000), last, ...waiting], INSTALLMENTS);
    await app.remove(last, ...waiting);
    return app;
  }

  it('refuses the Undo whole, then Restore all brings the payment and keeps the Installments', async () => {
    const app = await deletedTogether();
    const before = await app.stored();
    await expect(app.undo()).rejects.toMatchObject({ refusal: 'above-limit', items: 3 });
    expect(await app.stored()).toEqual(before);

    const result = await act(() => app.hooks.current.restoreAll.mutateAsync('g'));
    expect(result).toEqual({ restored: 1, kept: 2 });
    expect(await app.entries()).toEqual(['first', 'last', 'start']);
    expect(await app.bin()).toEqual(['w1', 'w2']);
    expect(await remaining(app)).toBe(0);
  });
});

describe('an Entry without a Loan', () => {
  it('still comes back when its Account was closed since', async () => {
    const row = testEntry({ id: 'groceries' as never });
    const app = await openLoanApp([row]);
    await app.remove(row);
    await seedSaved(
      app.tracker.write('entry:close', [
        { sql: 'UPDATE accounts SET is_closed = 1 WHERE id = ?', params: [DEFAULT_ACCOUNT_ID] },
      ]),
    );
    await app.undo();
    expect(await app.entries()).toEqual(['groceries', 'start']);
    expect(await app.bin()).toEqual([]);
  });
});

describe('an Undo that storage did not confirm', () => {
  /** A deleted payment; `count` says how often its row was inserted. */
  async function deletedPayment() {
    const row = paid('old', 25000);
    const app = await openLoanApp([row]);
    await app.remove(row);
    await app.storage.transaction([
      { sql: 'CREATE TABLE inserted (id TEXT)', params: [] },
      {
        sql: `CREATE TRIGGER count_inserts AFTER INSERT ON entries
              BEGIN INSERT INTO inserted VALUES (NEW.id); END`,
        params: [],
      },
    ]);
    const inserted = () => app.storage.query('SELECT id FROM inserted');
    return { app, inserted };
  }

  async function expectBackOnce({ app, inserted }: Awaited<ReturnType<typeof deletedPayment>>) {
    expect(app.tracker.getState().unsavedCount).toBe(0);
    expect(await inserted()).toEqual([{ id: 'old' }]);
    expect(await app.entries()).toEqual(['old', 'start']);
    expect(await app.bin()).toEqual([]);
    expect(await remaining(app)).toBe(75000);
  }

  it('a kept Undo is written once', async () => {
    const setup = await deletedPayment();
    const { app, inserted } = setup;
    const works = app.storage.transaction.bind(app.storage);
    app.storage.transaction = () => Promise.reject(new Error('disk full'));
    await expect(app.undo()).rejects.toThrow('Not saved yet');
    expect(await inserted()).toEqual([]);
    expect(await app.bin()).toEqual(['old']);
    app.storage.transaction = works;
    await act(() => app.tracker.flush());
    await expectBackOnce(setup);
  });

  it('an Undo sent twice is written once', async () => {
    const setup = await deletedPayment();
    const { app, inserted } = setup;
    const works = app.storage.transaction.bind(app.storage);
    let sent = 0;
    app.storage.transaction = async (statements) => {
      sent += 1;
      await works(statements);
      if (sent === 1) throw new Error('answer lost');
    };
    await expect(app.undo()).rejects.toThrow('Not saved yet');
    expect(await inserted()).toEqual([{ id: 'old' }]);
    await act(() => app.tracker.flush());
    expect(sent).toBe(2);
    await expectBackOnce(setup);
  });
});
