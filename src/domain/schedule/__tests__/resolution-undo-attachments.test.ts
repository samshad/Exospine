/**
 * Undo of Mark paid or Skip when the next Entry has an Attachment (M5.5 build plan §6 "Undo",
 * story 35). The expected answers are written by hand from the spec.
 */
import { describe, expect, it } from 'vitest';

import { checkUndo, planResolution, undoOf, type Entry, type UndoRefusal, utcMillis } from '../..';
import { account, day, NOW, waiting, waitingTransfer } from './schedule-fixtures';

type Stored = 'same' | 'changed' | 'gone';

const resolved = (rows: readonly Entry[]) => {
  const plan = planResolution(rows, {
    action: 'pay',
    paidOn: day('2027-02-05'),
    amount: null,
    fromNowOn: false,
    fallbackId: () => 'fb',
    stamp: 'now',
    now: NOW,
  });
  const undo = undoOf(plan);
  /** The stored rows at Undo: the resolved ones first, then the next ones, each as `state` says. */
  const current = (written: readonly Stored[], next: readonly Stored[]) => {
    const at = (row: Entry, updatedAt: Entry['updatedAt'], state: Stored): Entry | null =>
      state === 'gone'
        ? null
        : { ...row, updatedAt: state === 'same' ? updatedAt : utcMillis(7e3) };
    return [
      ...plan.rows.map((row, i) =>
        at(row, undo.written[i]?.updatedAt ?? NOW, written[i] ?? 'same'),
      ),
      ...plan.next.map((row, i) => at(row, undo.next[i]?.updatedAt ?? NOW, next[i] ?? 'same')),
    ];
  };
  return { undo, current };
};

const answer = (
  rows: readonly Entry[],
  written: readonly Stored[],
  next: readonly Stored[],
  nextHasLinks: boolean,
  isClosed = false,
) => {
  const { undo, current } = resolved(rows);
  expect(current(written, next)).toHaveLength(rows.length * 2);
  return checkUndo(undo, current(written, next), {
    accounts: [account({ isClosed })],
    nextHasLinks,
  });
};

type Case = [Stored, Stored, 'files' | 'no files', 'open' | 'closed', UndoRefusal | null];

const CASES: readonly Case[] = [
  ['same', 'same', 'no files', 'open', null],
  ['same', 'same', 'no files', 'closed', 'account-closed'],
  ['same', 'same', 'files', 'open', 'next-has-links'],
  ['same', 'same', 'files', 'closed', 'account-closed'],
  ['same', 'changed', 'no files', 'open', 'changed'],
  ['same', 'changed', 'no files', 'closed', 'changed'],
  ['same', 'changed', 'files', 'open', 'next-has-links'],
  ['same', 'changed', 'files', 'closed', 'account-closed'],
  ['same', 'gone', 'no files', 'open', 'changed'],
  ['same', 'gone', 'no files', 'closed', 'changed'],
  ['same', 'gone', 'files', 'open', 'changed'],
  ['same', 'gone', 'files', 'closed', 'changed'],
  ['changed', 'same', 'no files', 'open', 'changed'],
  ['changed', 'same', 'no files', 'closed', 'changed'],
  ['changed', 'same', 'files', 'open', 'changed'],
  ['changed', 'same', 'files', 'closed', 'changed'],
  ['changed', 'changed', 'no files', 'open', 'changed'],
  ['changed', 'changed', 'no files', 'closed', 'changed'],
  ['changed', 'changed', 'files', 'open', 'changed'],
  ['changed', 'changed', 'files', 'closed', 'changed'],
  ['changed', 'gone', 'no files', 'open', 'changed'],
  ['changed', 'gone', 'no files', 'closed', 'changed'],
  ['changed', 'gone', 'files', 'open', 'changed'],
  ['changed', 'gone', 'files', 'closed', 'changed'],
];

describe('checkUndo of a bill with an Attachment on the next one', () => {
  it.each(CASES)(
    'paid bill %s, next one %s, %s, Account %s: %s',
    (written, next, files, state, expected) => {
      expect(answer([waiting()], [written], [next], files === 'files', state === 'closed')).toBe(
        expected,
      );
    },
  );
});

describe('checkUndo of a Transfer with an Attachment on the next one', () => {
  const transfer = waitingTransfer('t');

  it.each<[string, Stored[], Stored[], UndoRefusal]>([
    ['one next half changed', ['same', 'same'], ['same', 'changed'], 'next-has-links'],
    ['both next halves changed', ['same', 'same'], ['changed', 'changed'], 'next-has-links'],
    ['one next half gone', ['same', 'same'], ['changed', 'gone'], 'changed'],
    ['one paid half changed', ['same', 'changed'], ['changed', 'same'], 'changed'],
  ])('%s', (_, written, next, expected) => {
    expect(answer(transfer, written, next, true)).toBe(expected);
  });
});
