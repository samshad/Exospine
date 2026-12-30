import { describe, expect, it } from 'vitest';
import {
  checkUndo,
  countUndo,
  planResolution,
  undoOf,
  undoRefusedText,
  utcMillis,
  type Entry,
} from '../..';
import { account, day, NOW, waiting } from './schedule-fixtures';

const plan = planResolution([waiting()], {
  action: 'pay',
  paidOn: day('2027-02-05'),
  amount: null,
  fromNowOn: false,
  fallbackId: () => 'fb',
  stamp: 'now',
  now: NOW,
});
const undo = undoOf(plan);

/** The rows as the resolution left them: written stamps, then the next rows at their stamps. */
const afterWrite = (): Entry[] => [
  ...plan.rows.map((row, index) => ({ ...row, updatedAt: undo.written[index]?.updatedAt ?? NOW })),
  ...plan.next.map((row, index) => ({ ...row, updatedAt: undo.next[index]?.updatedAt ?? NOW })),
];
const ctx = { accounts: [account()], nextHasLinks: false };

describe('undoOf', () => {
  it('stamps each row at least 1 ms after the one it replaced, like SET_STAMP', () => {
    const ahead = waiting({ updatedAt: utcMillis(9_000) });
    const fast = undoOf({ ...plan, before: [ahead] });
    expect(fast.written).toEqual([{ id: ahead.id, updatedAt: 9_001 }]);
    expect(undo.written).toEqual([{ id: plan.before[0]?.id, updatedAt: 5_000 }]);
    expect(undo.next).toEqual([{ id: `${waiting().id}_n1`, updatedAt: NOW }]);
  });
});

describe('checkUndo', () => {
  it('lets an untouched resolution be undone', () => {
    expect(checkUndo(undo, afterWrite(), ctx)).toBeNull();
  });

  it('refuses when a row or the next row is missing or at another stamp', () => {
    const [paid, next] = afterWrite();
    if (paid === undefined || next === undefined) throw new Error('fixture');
    expect(checkUndo(undo, [null, next], ctx)).toBe('changed');
    expect(checkUndo(undo, [paid, null], ctx)).toBe('changed');
    expect(checkUndo(undo, [{ ...paid, updatedAt: utcMillis(7_000) }, next], ctx)).toBe('changed');
    expect(checkUndo(undo, [paid, { ...next, updatedAt: utcMillis(7_000) }], ctx)).toBe('changed');
  });

  it('refuses when the Account is closed now', () => {
    const closed = { accounts: [account({ isClosed: true })], nextHasLinks: false };
    expect(checkUndo(undo, afterWrite(), closed)).toBe('account-closed');
  });

  it('refuses when the next one has attachments or needs attention (story 52)', () => {
    const reason = checkUndo(undo, afterWrite(), { ...ctx, nextHasLinks: true });
    expect(reason).toBe('next-has-links');
    expect(reason === null ? '' : undoRefusedText(reason)).toBe(
      "Couldn't undo. The next one has attachments or needs attention.",
    );
  });

  it('reports a changed row before a closed Account or links', () => {
    const closed = { accounts: [account({ isClosed: true })], nextHasLinks: true };
    expect(checkUndo(undo, [null, null], closed)).toBe('changed');
    expect(checkUndo(undo, afterWrite(), closed)).toBe('account-closed');
  });
});

describe('countUndo', () => {
  it('counts the undone and each refusal reason once', () => {
    expect(
      countUndo([null, 'changed', null, 'next-has-links', 'changed', 'account-closed']),
    ).toEqual({
      undone: 2,
      refused: [
        { reason: 'changed', count: 2 },
        { reason: 'account-closed', count: 1 },
        { reason: 'next-has-links', count: 1 },
      ],
    });
    expect(countUndo([null])).toEqual({ undone: 1, refused: [] });
  });
});
