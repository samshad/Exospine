import { describe, expect, it } from 'vitest';
import {
  binnedLoanFacts,
  buildDeleteBundle,
  type CivilDate,
  checkRestore,
  type CurrencyCode,
  type Loan,
  type LoanId,
  type LoanRestoreFacts,
  type MinorUnits,
  type RecentlyDeletedItem,
} from '../..';
import { standardEntry } from '../../__tests__/standard-entry-fixtures';
import { NOW, chequing, ctx, entryItem } from './fixtures';
import { startRow } from './start-fixture';

const loan: Loan = {
  id: 'loan1' as LoanId,
  name: 'Loan to Sam',
  direction: 'lent',
  principal: 100000 as MinorUnits,
  currency: 'USD' as CurrencyCode,
  bookId: 'home' as never,
  startMode: 'none',
  accountId: null,
  planKind: 'flexible',
  installmentCount: null,
  intervalCount: null,
  intervalUnit: null,
  firstDueDate: null,
  monthlyPayment: null,
  monthlyPaymentIsManual: false,
  countedCategoryId: null,
  interestCategoryId: null,
  installmentPaymentAmount: null,
  source: null,
  product: null,
  note: null,
  targetDate: null,
  colour: null,
  icon: null,
  emoji: null,
  archivedInstallmentCount: null,
  isPinned: true,
  isArchived: false,
  sortOrder: 0,
};

function item(): RecentlyDeletedItem {
  const entries = [
    standardEntry({ id: 'p1' as never, kind: 'loan-principal', loanId: loan.id }),
    standardEntry({
      id: 'w1' as never,
      kind: 'loan-payment',
      status: 'scheduled',
      loanId: loan.id,
      bookId: 'biz' as never,
      categoryId: null,
    }),
  ];
  const [first] = buildDeleteBundle([{ type: 'loan', loan, entries }], NOW, 'g1').items;
  if (first === undefined) throw new Error('fixture');
  return first;
}

const facts = (over: Partial<LoanRestoreFacts> = {}): LoanRestoreFacts => ({
  loan,
  remaining: 50000,
  started: 100000,
  paid: 50000,
  forgiven: 0,
  start: startRow('p1', '2026-12-01'),
  waiting: [],
  ...over,
});
const payment = (amount: number, over = {}) =>
  entryItem({
    kind: 'loan-payment',
    direction: 'inflow',
    loanId: loan.id,
    amount: amount as MinorUnits,
    occurredOn: '2026-12-05' as CivilDate,
    ...over,
  });

describe('Loan bin item (story 94)', () => {
  it('names the interest Category of the Loan, also with no Entry', () => {
    const interest = { ...loan, interestCategoryId: 'bank' as never };
    const [made] = buildDeleteBundle(
      [{ type: 'loan', loan: interest, entries: [] }],
      NOW,
      'g1',
    ).items;
    expect(made?.categoryIds).toEqual(['bank']);
  });

  it('is one item holding the Loan and its rows, naming what they use', () => {
    const made = item();
    expect(made).toMatchObject({
      id: 'g1:loan1',
      itemType: 'loan',
      itemId: 'loan1',
      title: 'Loan to Sam',
      amountMinor: 100000,
      currency: 'USD',
      bookIds: ['home', 'biz'],
    });
    expect(made.payload).toMatchObject({ type: 'loan', loan });
    expect(made.payload.type === 'loan' && made.payload.entries).toHaveLength(2);
  });

  it('writes one Delete Marker for the Loan and one per row', () => {
    const { markers, items } = buildDeleteBundle(
      [{ type: 'loan', loan, entries: [standardEntry({ id: 'p1' as never })] }],
      NOW,
      'g1',
    );
    expect(items).toHaveLength(1);
    expect(markers.map((m) => `${m.tableName}:${m.rowId}`)).toEqual(['loans:loan1', 'entries:p1']);
  });
});

describe('Restoring a Loan row (plan section 10 item 11)', () => {
  it('restores a Loan as is', () => {
    expect(checkRestore(item(), ctx())).toEqual({ kind: 'ok' });
  });

  it('asks first when the row names a Loan in Recently Deleted', () => {
    expect(checkRestore(payment(1000), ctx({ bin: [item()] }))).toEqual({
      kind: 'loan-in-recently-deleted',
      loanItemId: 'g1:loan1',
      loanName: 'Loan to Sam',
    });
  });

  it('restores a payment that fits', () => {
    expect(checkRestore(payment(50000), ctx({ loans: [facts()] }))).toEqual({ kind: 'ok' });
  });

  it.each([
    ['above-limit', payment(50001), facts()],
    ['settled', payment(1), facts({ remaining: 0 })],
    ['archived', payment(1), facts({ loan: { ...loan, isArchived: true } })],
    ['before-start', payment(1, { occurredOn: '2026-11-30' as CivilDate }), facts()],
  ])('refuses a payment that is %s', (reason, row, loans) => {
    expect(checkRestore(row, ctx({ loans: [loans] }))).toEqual({ kind: 'loan-refused', reason });
  });

  it.each([
    ['before', -1, 'ok'],
    ['with', 0, 'ok'],
    ['after', 1, 'loan-refused'],
  ])('judges an earlier lend row made %s the start row', (_, later, kind) => {
    const row = entryItem({
      kind: 'loan-principal',
      loanId: loan.id,
      amount: loan.principal,
      occurredOn: '2026-11-30' as CivilDate,
      createdAt: later as never,
    });
    expect(checkRestore(row, ctx({ loans: [facts()] })).kind).toBe(kind);
  });

  it('refuses a deleted waiting Installment onto a Loan that settled meanwhile', () => {
    const installment = payment(1000, {
      status: 'scheduled',
      occurredOn: '2027-01-10' as CivilDate,
    });
    expect(checkRestore(installment, ctx({ loans: [facts()] }))).toEqual({ kind: 'ok' });
    expect(checkRestore(installment, ctx({ loans: [facts({ remaining: 0 })] }))).toEqual({
      kind: 'loan-refused',
      reason: 'settled',
    });
  });

  const withInterest = { loanInterestAmount: 100 as MinorUnits };
  const scheduled = { status: 'scheduled' as const, occurredOn: '2027-01-10' as CivilDate };

  it.each([
    ['payment', payment(1000, withInterest)],
    ['waiting Installment', payment(1000, { ...withInterest, ...scheduled })],
  ])('refuses a %s with interest on a No-account Loan', (_, row) => {
    expect(checkRestore(row, ctx({ loans: [facts()] }))).toEqual({
      kind: 'loan-refused',
      reason: 'interest-no-account',
    });
  });

  it.each([
    ['without interest on a No-account Loan', payment(1000), facts()],
    [
      'with interest on an Account Loan',
      payment(1000, withInterest),
      facts({ loan: { ...loan, startMode: 'account' } }),
    ],
  ])('restores a payment %s', (_, row, loans) => {
    expect(checkRestore(row, ctx({ loans: [loans] }))).toEqual({ kind: 'ok' });
  });

  it('refuses a payment that does not fit even when its Account is closed', () => {
    const closed = { ...chequing, isClosed: true };
    expect(checkRestore(payment(50001), ctx({ accounts: [closed], loans: [facts()] }))).toEqual({
      kind: 'loan-refused',
      reason: 'above-limit',
    });
  });

  it('refuses a row whose Loan is gone for good', () => {
    expect(checkRestore(payment(1), ctx())).toEqual({ kind: 'loan-refused', reason: 'gone' });
  });

  it('leaves an Entry with no Loan alone', () => {
    expect(checkRestore(entryItem(), ctx())).toEqual({ kind: 'ok' });
  });
});

describe('A binned Loan as restore facts', () => {
  const facts = (entries: ReturnType<typeof standardEntry>[]) =>
    binnedLoanFacts({ type: 'loan', loan, entries } as never);
  const principal = (id: string, createdAt: number, amount: number) =>
    standardEntry({
      id: id as never,
      kind: 'loan-principal',
      loanId: loan.id,
      amount: amount as MinorUnits,
      occurredOn: '2026-12-01' as CivilDate,
      createdAt: createdAt as never,
    });

  it('reads Remaining from the Principal rows', () => {
    expect(facts([principal('p1', 1, 70000)]).remaining).toBe(70000);
  });

  it('falls back to the Loan principal when no Principal row is Posted', () => {
    const waiting = standardEntry({
      id: 'w1' as never,
      kind: 'loan-payment',
      status: 'scheduled',
      loanId: loan.id,
    });
    expect(facts([waiting])).toMatchObject({ remaining: 100000, start: null });
  });

  it('takes the earlier-created row as the start when two Principal rows share a date', () => {
    const rows = [principal('b', 2, 1000), principal('a', 1, 2000)];
    expect(facts(rows).start).toEqual({
      rowId: 'a',
      date: '2026-12-01',
      amount: 2000,
      createdAt: 1,
      hasTax: false,
    });
    expect(facts([principal('z', 1, 1), principal('y', 1, 1)]).start?.rowId).toBe('y');
  });
});
