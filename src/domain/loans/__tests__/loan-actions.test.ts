import { describe, expect, it } from 'vitest';
import { planForgive, planMore, planRespread, principalDirection } from '../..';
import { account, EUR } from '../../__tests__/standard-entry-fixtures';
import { changesOf, day, loan, m, waiting } from './loan-fixtures';

const date = day('2026-02-01');
const plan = [waiting('i1', '2026-03-01', 3000), waiting('i2', '2026-04-01', 3000)];

describe('planMore (story 85)', () => {
  const more = (over: Record<string, unknown> = {}) =>
    planMore({ loan: loan(), started: 100000, amount: 5000, date, accountId: null, ...over });

  it('adds a Principal row on the starting side of the Loan', () => {
    expect(more()).toMatchObject({
      ok: true,
      value: { kind: 'loan-principal', direction: 'outflow', amount: 5000, categoryId: null },
    });
    const borrowed = more({ loan: loan({ direction: 'borrowed' }) });
    expect(borrowed.ok && borrowed.value.direction).toBe('inflow');
    expect(principalDirection(loan({ direction: 'borrowed' }))).toBe('inflow');
  });

  it("refuses a date before the Loan's start, and takes the start day", () => {
    const start = day('2026-02-01');
    expect(more({ date: day('2026-01-31'), startDate: start })).toEqual({
      ok: false,
      error: 'before-start',
    });
    expect(more({ startDate: start }).ok).toBe(true);
  });

  it('refuses a closed, unknown or other-currency Account, and allows cash', () => {
    const id = account().id;
    const refused = { ok: false, error: 'account' };
    expect(more({ accountId: id, accounts: [account({ isClosed: true })] })).toEqual(refused);
    expect(more({ accountId: id, accounts: [] })).toEqual(refused);
    expect(more({ accountId: id, accounts: [account({ currency: EUR })] })).toEqual(refused);
    expect(more({ accountId: id, accounts: [account()] }).ok).toBe(true);
    expect(more({ accounts: [] }).ok).toBe(true);
  });

  it('is Flexible only, and refuses an archived Loan and a bad amount', () => {
    expect(more({ loan: loan({ planKind: 'installments' }) })).toEqual({
      ok: false,
      error: 'not-flexible',
    });
    expect(more({ loan: loan({ isArchived: true }) })).toEqual({ ok: false, error: 'archived' });
    expect(more({ amount: 0 })).toEqual({ ok: false, error: 'amount' });
    expect(more({ started: Number.MAX_SAFE_INTEGER })).toEqual({ ok: false, error: 'too-large' });
  });
});

describe('planForgive (stories 86, 87)', () => {
  const forgive = (over: Record<string, unknown> = {}) =>
    planForgive({
      loan: loan(),
      remaining: 6000,
      left: 6000,
      date,
      categoryId: null,
      categoryGone: false,
      waiting: plan,
      ...over,
    });

  it('writes one no-account Forgiveness for what is left and removes every Installment', () => {
    const result = forgive();
    if (!result.ok) throw new Error('refused');
    expect(result.value.row).toMatchObject({
      kind: 'loan-forgiveness',
      direction: 'outflow',
      amount: 6000,
      accountId: null,
      categoryId: null,
      title: 'Forgiven: Loan to Sam',
      loanInterestAmount: null,
    });
    expect(changesOf(result.value.changes)).toEqual(['i1:x', 'i2:x']);
  });

  it('carries the counted Category only when given one', () => {
    const result = forgive({ categoryId: 'cat' });
    expect(result.ok && result.value.row.categoryId).toBe('cat');
  });

  it('refuses a settled or archived Loan', () => {
    expect(forgive({ remaining: 0 })).toEqual({ ok: false, error: 'settled' });
    expect(forgive({ loan: loan({ isArchived: true }) })).toEqual({ ok: false, error: 'archived' });
  });

  it('refuses when another amount is left than the person saw; a settled Loan says settled', () => {
    expect(forgive({ left: 5999 })).toEqual({ ok: false, error: 'left-changed' });
    expect(forgive({ left: 6001 })).toEqual({ ok: false, error: 'left-changed' });
    expect(forgive({ remaining: 0, left: 6000 })).toEqual({ ok: false, error: 'settled' });
  });
});

describe('planRespread (story 90)', () => {
  it('removes the old Installments and spreads what is left evenly', () => {
    const result = planRespread({
      remaining: m(10000),
      count: 3,
      every: 1,
      unit: 'monthly',
      firstOn: day('2026-03-31'),
      payEach: null,
      waiting: plan,
    });
    if (!result.ok) throw new Error('refused');
    expect(changesOf(result.value.changes)).toEqual(['i1:x', 'i2:x']);
    expect(result.value.created.map((i) => `${i.dueOn}:${String(i.amount)}`)).toEqual([
      '2026-03-31:3333',
      '2026-04-30:3333',
      '2026-05-31:3334',
    ]);
  });

  it('refuses nothing left and an impossible count', () => {
    const base = {
      every: 1,
      unit: 'monthly',
      firstOn: date,
      payEach: null,
      waiting: plan,
    } as const;
    expect(planRespread({ ...base, remaining: m(0), count: 2 })).toEqual({
      ok: false,
      error: 'amount',
    });
    expect(planRespread({ ...base, remaining: m(1), count: 2 })).toEqual({
      ok: false,
      error: 'count',
    });
  });
});
