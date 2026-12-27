import { createEntryStatement } from '@/db/repositories/entries-repository';
import { deleteBundleStatements } from '@/db/repositories/recently-deleted-repository';
import { loanRow, loanStatement, testLoan } from '@/db/testing/loan-fixture';
import {
  buildDeleteBundle,
  type CurrencyCode,
  type EntryId,
  type Loan,
  type LoanId,
  utcMillis,
} from '@/domain';
import { act, screen, within } from '@testing-library/react';
import { describe, expect, it, onTestFinished, vi } from 'vitest';

import { entryTarget, itemRow, lunch, NOW, renderBin } from './helpers/bin-app';
import { openKeptApp } from './helpers/kept-app';

const EUR = 'EUR' as CurrencyCode;
const LOAN = 'l1' as LoanId;
/** The Loan as it was when the payment was deleted: lent in CAD. */
const lentLoan = testLoan({ id: LOAN, name: 'Loan to Sam' });
const payment = loanRow('m1', LOAN, 'loan-payment', 1000, { direction: 'inflow', title: 'Paid' });
const borrowedPayment = { ...payment, direction: 'outflow' as const };
/** A Loan "Not from my accounts" that is in EUR now, and a payment on it with its counted Category. */
const { categoryId } = lunch('x');
const countedLoan = { ...lentLoan, countedCategoryId: categoryId, currency: EUR };
const countedPayment = { ...payment, categoryId };

const NOW_EUR =
  'This loan is now in EUR, but this entry is in CAD. It can come back once the loan is in CAD again.';
const NOW_BORROWED =
  'This loan is now borrowed, but this entry is from when it was lent. It can come back once the loan is lent again.';
const NOW_LENT =
  'This loan is now lent, but this entry is from when it was borrowed. It can come back once the loan is borrowed again.';
const NOW_BORROWED_EUR =
  'This loan is now borrowed in EUR, but this entry is from when it was lent in CAD. It can come back once the loan is lent in CAD again.';
const NOW_LENT_EUR =
  'This loan is now lent in EUR, but this entry is from when it was borrowed in CAD. It can come back once the loan is borrowed in CAD again.';

describe('Recently Deleted: a payment whose Loan changed currency or side (#663)', () => {
  it.each<[string, Partial<Loan>, typeof payment, string]>([
    ['another currency', { currency: EUR }, payment, NOW_EUR],
    ['borrowed now', { direction: 'borrowed' }, payment, NOW_BORROWED],
    ['lent now', {}, borrowedPayment, NOW_LENT],
    ['both changed', { currency: EUR, direction: 'borrowed' }, payment, NOW_BORROWED_EUR],
    ['both changed, lent now', { currency: EUR }, borrowedPayment, NOW_LENT_EUR],
  ])('says why it cannot come back, and keeps it: %s', async (_, change, entry, text) => {
    const { user, rows } = renderBin(
      [{ group: 'e', at: NOW - 1000, targets: [entryTarget(entry)] }],
      [loanStatement({ ...lentLoan, ...change })],
    );
    await user.click(within(await itemRow('Paid')).getByRole('button', { name: 'Restore' }));
    const dialog = await screen.findByRole('dialog', { name: 'Cannot restore entry' });
    expect(within(dialog).getByText(text)).toBeVisible();
    expect(await rows('SELECT id FROM entries')).toEqual([]);
    expect(await rows('SELECT item_id FROM recently_deleted')).toEqual([{ item_id: 'm1' }]);
  });

  it('offers "Restore without loan", which writes once on a double click', async () => {
    const { user, rows } = renderBin(
      [{ group: 'e', at: NOW - 1000, targets: [entryTarget(countedPayment)] }],
      [loanStatement(countedLoan)],
    );
    const restore = async () => {
      await user.click(within(await itemRow('Paid')).getByRole('button', { name: 'Restore' }));
      return within(await screen.findByRole('dialog', { name: 'Cannot restore entry' }));
    };
    await user.click((await restore()).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    const button = (await restore()).getByRole('button', { name: 'Restore without loan' });
    act(() => {
      button.click();
      button.click();
    });
    expect(await screen.findByText('Entry restored')).toBeVisible();
    expect(screen.getAllByText('Entry restored')).toHaveLength(1);
    expect(await rows('SELECT loan_id AS l, kind AS k, currency AS c FROM entries')).toEqual([
      { l: null, k: 'standard', c: 'CAD' },
    ]);
    expect(await rows('SELECT item_id FROM recently_deleted')).toEqual([]);
  });

  it('"Restore without loan" whose answer is lost brings the row back once', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
    vi.setSystemTime(NOW);
    onTestFinished(() => {
      vi.useRealTimers();
    });
    const bundle = buildDeleteBundle([entryTarget(countedPayment)], utcMillis(NOW - 1000), 'e');
    const app = await openKeptApp('/settings/recently-deleted', [
      loanStatement(countedLoan),
      createEntryStatement(countedPayment),
      ...deleteBundleStatements(bundle),
    ]);
    await app.user.click(within(await itemRow('Paid')).getByRole('button', { name: 'Restore' }));
    const button = await screen.findByRole('button', { name: 'Restore without loan' });
    app.loseAnswer();
    act(() => {
      button.click();
    });
    await app.settle();
    const once = [{ id: 'm1', loan_id: null, kind: 'standard' }];
    expect(await app.query('SELECT id, loan_id, kind FROM entries')).toEqual(once);
    expect(app.unsaved()).toBe(1);
    await app.retry();
    expect(await app.query('SELECT id, loan_id, kind FROM entries')).toEqual(once);
    expect(await app.query('SELECT item_id FROM recently_deleted')).toEqual([]);
    expect(app.unsaved()).toBe(0);
  });

  it('"Restore all" brings back the row in the currency of the Loan and says that one stayed', async () => {
    const loan = { ...lentLoan, currency: EUR };
    const start = loanRow('start', LOAN, 'loan-principal', 50000, { currency: EUR });
    const inEuro = { ...payment, id: 'm2' as EntryId, currency: EUR };
    const { user, rows } = renderBin(
      [{ group: 'e', at: NOW - 1000, targets: [entryTarget(payment), entryTarget(inEuro)] }],
      [loanStatement(loan), createEntryStatement(start)],
    );
    await user.click(await screen.findByRole('button', { name: 'Restore all' }));
    expect(
      await screen.findByText(
        '1 entry restored. 1 entry stayed in Recently Deleted because it cannot be restored yet. Restore it on its own to see why.',
      ),
    ).toBeVisible();
    expect(await rows('SELECT id FROM entries ORDER BY id')).toEqual([
      { id: 'm2' },
      { id: 'start' },
    ]);
    expect(await rows('SELECT item_id FROM recently_deleted')).toEqual([{ item_id: 'm1' }]);
  });

  it('"Restore both" says the same sentence, and brings nothing back', async () => {
    const loan = { ...lentLoan, currency: EUR };
    const start = loanRow('start', LOAN, 'loan-principal', 50000, { currency: EUR });
    const { user, rows } = renderBin(
      [
        { group: 'e', at: NOW - 2000, targets: [entryTarget(payment)] },
        { group: 'l', at: NOW - 1000, targets: [{ type: 'loan', loan, entries: [start] }] },
      ],
      [loanStatement(loan), createEntryStatement(start)],
    );
    await user.click(within(await itemRow('Paid')).getByRole('button', { name: 'Restore' }));
    const choice = await screen.findByRole('dialog', { name: 'Loan is in Recently Deleted' });
    await user.click(within(choice).getByRole('button', { name: 'Restore both' }));
    const dialog = await screen.findByRole('dialog', { name: 'Cannot restore entry' });
    expect(within(dialog).getByText(NOW_EUR)).toBeVisible();
    expect(await rows('SELECT id FROM entries')).toEqual([]);
    expect(await rows('SELECT id FROM loans')).toEqual([]);
    expect(await rows('SELECT item_id FROM recently_deleted ORDER BY item_id')).toEqual([
      { item_id: 'l1' },
      { item_id: 'm1' },
    ]);
  });
});
