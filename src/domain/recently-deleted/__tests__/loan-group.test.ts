import { describe, expect, it } from 'vitest';
import {
  type CivilDate,
  type Entry,
  type LoanId,
  loanRowsRefused,
  type LoanRestoreFacts,
  type MinorUnits,
  planGroupRestore,
} from '../..';
import { TOO_LARGE } from '../../money/total-amount';
import { standardEntry } from '../../__tests__/standard-entry-fixtures';
import { chequing, ctx, entryItem } from './fixtures';
import { LENT_FACTS, startRow } from './start-fixture';

const LOAN = 'loan1' as LoanId;
const LENT = { id: LOAN, ...LENT_FACTS, startMode: 'account' as const };

/** 1,000.00 lent on 1 Dec, 500.00 of it paid. */
const facts = (over: Partial<LoanRestoreFacts> = {}): LoanRestoreFacts => {
  const base = {
    loan: LENT,
    started: 100000,
    paid: 50000,
    forgiven: 0,
    start: startRow('start', '2026-12-01'),
    waiting: [],
    ...over,
  };
  const left = Number(base.started) - Number(base.paid) - Number(base.forgiven);
  return { remaining: Math.max(0, left), ...base };
};

const values = (id: string, kind: Entry['kind'], amount: number, over: Partial<Entry> = {}) => ({
  id: id as never,
  kind,
  loanId: LOAN,
  accountId: chequing.id,
  amount: amount as MinorUnits,
  occurredOn: '2026-12-05' as CivilDate,
  ...over,
});
const pay = (id: string, amount: number, over: Partial<Entry> = {}) =>
  standardEntry(values(id, 'loan-payment', amount, { direction: 'inflow', ...over }));
const forgive = (id: string, amount: number) =>
  standardEntry(values(id, 'loan-forgiveness', amount));
const more = (id: string, amount: number, over: Partial<Entry> = {}) =>
  standardEntry(values(id, 'loan-principal', amount, over));
const waiting = (id: string, amount: number) => pay(id, amount, { status: 'scheduled' });

const refused = (rows: Entry[], loan = facts()) =>
  Object.fromEntries(loanRowsRefused(rows, [loan], 'undo'));

describe('Loan rows that come back together never pay too much (S2, #663)', () => {
  it('refuses a lend row below what is paid when what is lent now is too large to count', () => {
    const loan = facts({ start: null, started: TOO_LARGE, remaining: TOO_LARGE });
    expect(refused([more('less', 40000)], loan)).toEqual({ less: 'below-limit' });
    expect(refused([more('enough', 50000)], loan)).toEqual({});
  });

  it('lets rows back that fill what is left exactly', () => {
    expect(refused([pay('a', 30000), forgive('b', 20000)])).toEqual({});
  });

  it('refuses the row that no longer fits beside the others, as above the limit', () => {
    expect(refused([pay('a', 40000), pay('b', 40000)])).toEqual({ b: 'above-limit' });
    expect(refused([pay('a', 50000), forgive('b', 1)])).toEqual({ b: 'above-limit' });
    expect(refused([pay('a', 50000), waiting('w', 100)])).toEqual({ w: 'above-limit' });
  });

  it('says settled only when the Loan itself is settled', () => {
    const settled = facts({ paid: 100000 });
    expect(refused([pay('a', 1), waiting('w', 100)], settled)).toEqual({
      a: 'settled',
      w: 'settled',
    });
  });

  it('counts lend more rows first, wherever they stand', () => {
    const settled = facts({ paid: 100000 });
    expect(refused([waiting('w', 5), pay('a', 20000), more('m', 20000)], settled)).toEqual({
      w: 'above-limit',
    });
  });

  it('counts what was paid above the amount lent before a lend more row raises it', () => {
    // 1,000.00 lent and 1,200.00 paid while the lend more row of 500.00 is deleted: 300.00 fits.
    const over = facts({ paid: 120000 });
    expect(refused([more('m', 50000), pay('a', 30000)], over)).toEqual({});
    expect(refused([more('m', 50000), pay('a', 30001)], over)).toEqual({ a: 'above-limit' });
  });

  it('adds up each Loan alone and leaves other Entries out', () => {
    const other = { loan: { ...LENT, id: 'loan2' as LoanId } };
    const rows = [
      pay('a', 50000),
      pay('b', 50000, { loanId: other.loan.id }),
      standardEntry({ id: 'plain' as never, amount: 999999 as MinorUnits }),
    ];
    expect(loanRowsRefused(rows, [facts(), facts(other)], 'undo').size).toBe(0);
  });

  it('refuses every row of a Loan that is gone for good', () => {
    expect(Object.fromEntries(loanRowsRefused([pay('a', 1)], [], 'undo'))).toEqual({ a: 'gone' });
  });
});

describe('rows with interest take only their Loan part of what is left', () => {
  const owed = () => facts({ started: 1_000_000, paid: 0, start: null });
  const interest = (value: number) => ({
    loanInterestAmount: value as Entry['loanInterestAmount'],
  });

  it('brings 12 payments of 880.00 for 10,000.00 back together', () => {
    const rows = Array.from({ length: 12 }, (_, n) =>
      pay(`p${String(n)}`, 88000, interest(n === 11 ? 4663 : 4667)),
    );
    expect(refused(rows, owed())).toEqual({});
  });

  it('six waiting and six older ones are not another plan', () => {
    const time = (at: number) => at as Entry['createdAt'];
    const planned = { status: 'scheduled' as const, createdAt: time(1), ...interest(4667) };
    const old = Array.from({ length: 6 }, (_, n) => pay(`old${String(n)}`, 88000, planned));
    const live = Array.from({ length: 6 }, () => ({
      amount: 88000 as MinorUnits,
      interest: 4667 as MinorUnits,
      createdAt: time(2),
      updatedAt: time(2),
    }));
    const loan = { ...owed(), waiting: live };
    expect(Object.fromEntries(loanRowsRefused(old, [loan], 'restore'))).toEqual({});
  });
});

describe('two payment plans in one Restore (S5, #663)', () => {
  it('a row that cannot come back neither counts nor decides which plan is the newest', () => {
    const at = (createdAt: number, over: Partial<Entry> = {}) => ({
      status: 'scheduled' as const,
      createdAt: createdAt as Entry['createdAt'],
      ...over,
    });
    const old = [pay('old1', 25000, at(1)), pay('old2', 25000, at(1))];
    const wrongSide = pay('new', 25000, at(2, { direction: 'outflow' }));
    expect(Object.fromEntries(loanRowsRefused([wrongSide, ...old], [facts()], 'restore'))).toEqual({
      new: { kind: 'other-side', loanDirection: 'lent' },
    });
  });

  it('old rows come back beside another plan while all of it fits what is left, not a cent more', () => {
    const time = (at: number) => at as Entry['createdAt'];
    const amounts = { amount: 25000 as MinorUnits, interest: null };
    const live = { ...amounts, createdAt: time(2), updatedAt: time(2) };
    const old = (amount: number) => pay('old', amount, { status: 'scheduled', createdAt: time(1) });
    const back = (amount: number) =>
      Object.fromEntries(loanRowsRefused([old(amount)], [facts({ waiting: [live] })], 'restore'));
    expect(back(25000)).toEqual({});
    expect(back(25001)).toEqual({ old: 'other-plan' });
  });
});

describe('an archived Loan', () => {
  const archived = facts({ loan: { ...LENT, isArchived: true } });

  it('takes payment, forgiveness and lend more rows back on Undo, within what is left', () => {
    expect(refused([pay('a', 30000), forgive('b', 30000), more('m', 10000)], archived)).toEqual({});
    expect(refused([pay('a', 50001)], archived)).toEqual({ a: 'above-limit' });
  });

  it('never takes a waiting Installment back', () => {
    expect(refused([waiting('w', 100)], archived)).toEqual({ w: 'archived' });
  });

  it('refuses all of them in Recently Deleted', () => {
    const rows = [pay('a', 1), more('m', 1)];
    expect(Object.fromEntries(loanRowsRefused(rows, [archived], 'restore'))).toEqual({
      a: 'archived',
      m: 'archived',
    });
  });
});

describe('the start row in the group', () => {
  const start = more('start', 100000, { occurredOn: '2026-12-01' as CivilDate });

  it('replaces the principal, so nothing is refused and nothing is paid twice', () => {
    // No lend row is left: what was lent is read from the Loan itself.
    const none = facts({ start: null });
    expect(refused([pay('a', 50000), start], none)).toEqual({});
    expect(refused([pay('a', 50001), start], none)).toEqual({ a: 'above-limit' });
  });

  it('comes back before a later lend more row, and the payments after it too', () => {
    const later = facts({ started: 20000, paid: 0, start: startRow('m', '2026-12-10') });
    expect(refused([pay('a', 50000), start], later)).toEqual({});
    const early = pay('early', 1, { occurredOn: '2026-11-30' as CivilDate });
    expect(refused([early, start], later)).toEqual({});
  });
});

describe('a group whose Loan has not changed since always comes back', () => {
  /** The rows of one Loan that was right: 1,000.00 and 300.00 lent, 1,300.00 paid or forgiven or waiting. */
  const rows = [
    more('start', 100000, { occurredOn: '2026-12-01' as CivilDate }),
    more('more', 30000),
    pay('p1', 80000),
    pay('p2', 20000),
    forgive('f', 10000),
    waiting('w', 20000),
  ];
  const sum = (of: Entry[], kind: Entry['kind']) =>
    of
      .filter((row) => row.kind === kind && row.status === 'posted')
      .reduce((total, row) => total + row.amount, 0);

  /** The facts as they are read once `gone` are deleted. */
  function without(gone: Entry[]): LoanRestoreFacts {
    const live = rows.filter((row) => !gone.includes(row));
    const [first] = live.filter((row) => row.kind === 'loan-principal');
    return facts({
      started: first === undefined ? 100000 : sum(live, 'loan-principal'),
      paid: sum(live, 'loan-payment'),
      forgiven: sum(live, 'loan-forgiveness'),
      start: first === undefined ? null : startRow(first.id, first.occurredOn),
    });
  }

  it('whichever rows were deleted', () => {
    const failed: string[][] = [];
    for (let mask = 1; mask < 2 ** rows.length; mask += 1) {
      const gone = rows.filter((_, index) => (mask >> index) % 2 === 1);
      if (Object.keys(refused(gone, without(gone))).length > 0) failed.push(gone.map((r) => r.id));
    }
    expect(failed).toEqual([]);
  });
});

describe('Restore all with Loan rows', () => {
  const item = (entry: Entry) => entryItem(entry, entry.accountId ?? undefined);
  const plan = (entries: Entry[], over = {}, loan = facts()) => {
    const { restore, kept } = planGroupRestore(entries.map(item), ctx({ loans: [loan], ...over }));
    return {
      restore: restore.map(({ itemId }) => itemId),
      kept: kept.map(({ item: { itemId }, check }) => [itemId, check]),
    };
  };

  it('brings back the rows that fit together and keeps the others', () => {
    expect(plan([pay('a', 40000), pay('b', 40000), pay('c', 10000)])).toEqual({
      restore: ['a', 'c'],
      kept: [['b', { kind: 'loan-refused', reason: 'above-limit' }]],
    });
  });

  it('counts only the rows that nothing else stops', () => {
    const closed = { ...chequing, id: 'closed' as never, isClosed: true };
    const onClosed = { accountId: closed.id };
    const over = { accounts: [chequing, closed] };
    const paid = plan([pay('a', 40000, onClosed), pay('b', 40000)], over);
    expect(paid.restore).toEqual(['b']);
    expect(paid.kept).toMatchObject([['a', { kind: 'account-closed' }]]);
    const lent = plan([more('m', 40000, onClosed), pay('b', 60000)], over);
    expect(lent.restore).toEqual([]);
    expect(lent.kept).toMatchObject([
      ['m', { kind: 'account-closed' }],
      ['b', { kind: 'loan-refused', reason: 'above-limit' }],
    ]);
  });

  it('holds back the row with interest on a No-account Loan, which stops an Undo of all', () => {
    const rows = [pay('a', 10000), pay('b', 10000, { loanInterestAmount: 100 as MinorUnits })];
    const loan = facts({ loan: { ...LENT, startMode: 'none' } });
    // An Undo writes nothing when any row is refused.
    expect(refused(rows, loan)).toEqual({ b: 'interest-no-account' });
    expect(plan(rows, {}, loan)).toEqual({
      restore: ['a'],
      kept: [['b', { kind: 'loan-refused', reason: 'interest-no-account' }]],
    });
  });

  it('brings a payment back with the lend more row that makes room for it', () => {
    expect(plan([pay('a', 60000), more('m', 10000)]).restore).toEqual(['a', 'm']);
  });
});
