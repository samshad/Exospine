import { act } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { testEntry } from '../testing/entry-fixture';
import { loanRow } from '../testing/loan-fixture';
import { INSTALLMENTS, LOAN } from './loan-action-setup';
import { lent, type LoanApp, openLoanApp, paid } from './undo-loan-setup';

/** The Undo is refused for `refusal`, and not one stored row changed. */
async function expectRefused(app: LoanApp, refusal: string, items = 1) {
  const before = await app.stored();
  await expect(app.undo()).rejects.toMatchObject({ refusal, items });
  expect(await app.stored()).toEqual(before);
}

const waiting = (id: string) =>
  paid(id, 25000, { status: 'scheduled', occurredOn: '2027-01-10' as never });

describe('Undo of one deleted Loan row, 1,000.00 lent', () => {
  it('refuses a payment of 250.00 when 1,000.00 was paid since', async () => {
    const row = paid('old', 25000);
    const app = await openLoanApp([row]);
    await app.remove(row);
    await app.add(paid('new', 100000));
    await expectRefused(app, 'settled');
    expect(await app.entries()).toEqual(['new', 'start']);
    expect(await app.bin()).toEqual(['old']);
  });

  it('refuses a payment of 250.00 when 900.00 was paid since', async () => {
    const row = paid('old', 25000);
    const app = await openLoanApp([row]);
    await app.remove(row);
    await app.add(paid('new', 90000));
    await expectRefused(app, 'above-limit');
  });

  it('brings one payment that still fits back', async () => {
    const row = paid('old', 25000);
    const app = await openLoanApp([row]);
    await app.remove(row);
    await app.add(paid('new', 75000));
    await app.undo();
    expect(await app.entries()).toEqual(['new', 'old', 'start']);
    expect(await app.bin()).toEqual([]);
  });

  it('refuses forgiveness that is more than what is left now', async () => {
    const row = loanRow('old', LOAN, 'loan-forgiveness', 25000);
    const app = await openLoanApp([row]);
    await app.remove(row);
    await app.add(paid('new', 90000));
    await expectRefused(app, 'above-limit');
  });

  it('brings a lend more row back, also on a settled Loan', async () => {
    const row = lent('more', 20000);
    const app = await openLoanApp([row]);
    await app.remove(row);
    await app.add(paid('new', 100000));
    await app.undo();
    expect(await app.entries()).toEqual(['more', 'new', 'start']);
  });

  it('brings a waiting Installment back', async () => {
    const row = waiting('w1');
    const app = await openLoanApp([row, waiting('w2')], INSTALLMENTS);
    await app.remove(row);
    await app.undo();
    expect(await app.entries()).toEqual(['start', 'w1', 'w2']);
  });

  it('refuses a waiting Installment when the Loan was archived since', async () => {
    const row = waiting('w1');
    const app = await openLoanApp([row, waiting('w2')], INSTALLMENTS);
    await app.remove(row);
    await act(() => app.hooks.current.archive.mutateAsync(LOAN));
    await expectRefused(app, 'archived');
    expect(await app.entries()).toEqual(['start']);
  });
});

describe('Undo when the Loan itself was deleted', () => {
  /** One payment deleted, then the Loan; returns the Loan's item id. */
  async function loanDeleted() {
    const row = paid('old', 25000);
    const app = await openLoanApp([row]);
    await app.remove(row);
    const result = await act(() => app.hooks.current.deleteLoan.mutateAsync({ loanId: LOAN }));
    if (result.kind !== 'deleted') throw new Error('Loan not deleted');
    return { app, itemId: result.itemId };
  }

  it('refuses a payment while its Loan is in Recently Deleted too', async () => {
    const { app } = await loanDeleted();
    await expectRefused(app, 'loan-in-recently-deleted');
    expect(await app.bin()).toEqual([LOAN, 'old']);
  });

  it('refuses a payment whose Loan is gone for good', async () => {
    const { app, itemId } = await loanDeleted();
    await act(() => app.hooks.current.deleteForever.mutateAsync(itemId));
    await expectRefused(app, 'gone');
    expect(await app.bin()).toEqual(['old']);
  });

  it('brings a whole Loan back, and then its payment', async () => {
    const { app, itemId } = await loanDeleted();
    await act(() => app.hooks.current.undoDeleteLoan.mutateAsync({ itemId }));
    expect(await app.entries()).toEqual(['start']);
    await app.undo();
    expect(await app.entries()).toEqual(['old', 'start']);
    expect(await app.bin()).toEqual([]);
  });
});

describe('Undo of Entries deleted together', () => {
  const pair = [paid('a', 40000), paid('b', 40000)] as const;
  const groceries = testEntry({ id: 'groceries' as never });

  it('refuses two payments that each fit but not together, and the other Entry with them', async () => {
    const app = await openLoanApp([...pair, groceries]);
    await app.remove(...pair, groceries);
    await app.add(paid('new', 50000));
    await expectRefused(app, 'above-limit', 3);
    expect(await app.entries()).toEqual(['new', 'start']);
  });

  it('brings two payments back that fit together', async () => {
    const app = await openLoanApp([...pair, groceries]);
    await app.remove(...pair, groceries);
    await app.add(paid('new', 20000));
    await app.undo();
    expect(await app.entries()).toEqual(['a', 'b', 'groceries', 'new', 'start']);
  });
});
