/** Undo of closing an Account when something changes, or fails, between its read and its write. */
import { buildDeleteBundle, type Entry, type EntryId, utcMillis } from '@/domain';
import { UncheckedSaveError } from '@/shared/lib/retrying-save';
import { act } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createEntryStatement } from '../repositories/entries-repository';
import {
  deleteBundleStatements,
  listAllBinItems,
} from '../repositories/recently-deleted-repository';
import { restoreItemsStatements } from '../repositories/recently-deleted-restore';
import { testEntry } from '../testing/entry-fixture';
import { failReads } from '../testing/fail-reads';
import { goalStatement, testGoal } from '../testing/goal-fixture';
import { single } from './delete-trim-setup';
import { LOAN } from './loan-action-setup';
import {
  account,
  closedAccount,
  idsOf,
  other,
  outcome,
  planWith,
  respread,
  secondLoan,
  wait,
  waitingRows,
} from './undo-close-setup';
import { lent, type LoanApp, paid } from './undo-loan-setup';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2026-12-19T12:00:00Z') });
});
afterEach(() => {
  vi.useRealTimers();
});

const GROUP_READ = 'WHERE group_id = ?';

type Closed = Awaited<ReturnType<typeof closedAccount>>;
type Change = (closed: Closed) => Promise<unknown>;

/** `change` lands after the Undo has read and before it writes; returns how many stayed. */
const pressed = async (closed: Closed, change: Change) => {
  const { storage } = closed.app;
  const works = storage.transaction.bind(storage);
  storage.transaction = async (statements) => {
    storage.transaction = works;
    await change(closed);
    await works(statements);
  };
  return (await closed.undoClose()).stayed;
};
/** Storage refuses the Undo; the Save Tracker keeps it, and `change` lands before it is saved. */
const kept = async (closed: Closed, change: Change) => {
  const { app, undoClose } = closed;
  const works = app.storage.transaction.bind(app.storage);
  app.storage.transaction = () => Promise.reject(new Error('disk full'));
  await expect(undoClose()).rejects.toThrow('Not saved yet');
  app.storage.transaction = works;
  await change(closed);
  await act(() => app.tracker.flush());
  // The check after a late save runs as an after-step.
  await act(() => app.tracker.finish());
  expect(app.lateCloses).toHaveLength(1);
  const [late] = app.lateCloses;
  return late === 'unchecked' ? late : late?.stayed;
};

const itemOf = async (app: LoanApp, entry: Entry | undefined) => {
  const item = (await listAllBinItems(app.storage)).find(({ itemId }) => itemId === entry?.id);
  if (item === undefined) throw new Error('not in Recently Deleted');
  return item;
};

describe.each([
  ['a press', pressed],
  ['an Undo that waited', kept],
])('between the read and the write of %s', (_, undoWhile) => {
  it('holds back only the Loan that changed, and opens the Account', async () => {
    const closed = await closedAccount({ prepare: secondLoan });
    const { app, old, groupId } = closed;
    const stayed = await undoWhile(closed, () =>
      app.storage.transaction([createEntryStatement(paid('all', 100000))]),
    );
    const ofLoan = (own: boolean) => idsOf(old.filter((row) => (row.loanId === LOAN) === own));
    expect(ofLoan(true)).toHaveLength(4);
    expect(await outcome(app, groupId)).toEqual({
      closed: false,
      waiting: ofLoan(false),
      waitingSum: 100000,
      bin: ofLoan(true),
    });
    expect(stayed).toBe(4);
  });

  it('leaves the other rows out when one was deleted forever in another tab', async () => {
    const closed = await closedAccount();
    const { app, old, groupId } = closed;
    const stayed = await undoWhile(closed, async () => {
      const { id } = await itemOf(app, old[0]);
      await app.storage.transaction([
        { sql: 'DELETE FROM recently_deleted WHERE id = ?', params: [id] },
      ]);
    });
    expect(await outcome(app, groupId)).toEqual({
      closed: false,
      waiting: [],
      waitingSum: 0,
      bin: idsOf(old.slice(1)),
    });
    expect(stayed).toBe(3);
  });

  it('keeps one row, not two, when it was restored in another tab', async () => {
    const closed = await closedAccount();
    const { app, old, groupId } = closed;
    const stayed = await undoWhile(closed, async () => {
      const item = await itemOf(app, old[0]);
      await app.storage.transaction(restoreItemsStatements([item], utcMillis(Date.now())));
    });
    expect(await outcome(app, groupId)).toEqual({
      closed: false,
      waiting: idsOf(old.slice(0, 1)),
      waitingSum: 25000,
      bin: idsOf(old.slice(1)),
    });
    expect(stayed).toBe(3);
  });
});

describe.each([
  ['a press', pressed],
  ['an Undo that waited', kept],
])('a Loan that has less left changes again before the write of %s', (_, undoWhile) => {
  it('trims nothing: the moved Installment is whole and the stopped ones stay', async () => {
    const more = lent('more', 20000);
    const closed = await closedAccount({
      prepare: planWith(more),
      choose: (_row, index) =>
        index === 3 ? { kind: 'move', accountId: other.id } : { kind: 'stop' },
    });
    const { app, old, groupId } = closed;
    await single(app, more);
    const stayed = await undoWhile(closed, () =>
      app.storage.transaction([createEntryStatement(paid('new', 10000))]),
    );
    expect(await outcome(app, groupId)).toEqual({
      closed: false,
      waiting: idsOf(old.slice(3)),
      waitingSum: 30000,
      bin: idsOf(old.slice(0, 3)),
    });
    expect((await waitingRows(app)).map((row) => row.accountId)).toEqual([account.id]);
    expect(stayed).toBe(3);
  });
});

describe('the tab closes while the Undo waits', () => {
  it.each([
    ['storage works again: it is saved', false, 0],
    ['storage still refuses: nothing is written, and the next start tells', true, 1],
  ])('%s', async (_, refuses, unsaved) => {
    const { app, old, groupId, undoClose } = await closedAccount();
    const works = app.storage.transaction.bind(app.storage);
    app.storage.transaction = () => Promise.reject(new Error('disk full'));
    await expect(undoClose()).rejects.toThrow('Not saved yet');
    if (!refuses) app.storage.transaction = works;
    await app.handOver();
    expect(await outcome(app, groupId)).toMatchObject({
      closed: refuses,
      waiting: refuses ? [] : idsOf(old),
      bin: refuses ? idsOf(old) : [],
    });
    expect(app.countedUnsaved()).toBe(unsaved);
  });
});

describe('the count after the write fails', () => {
  it('is read again, and then says how many stayed', async () => {
    const { app, undoClose } = await closedAccount();
    await respread(app);
    failReads(app.storage, GROUP_READ, 1, 1);
    expect(await undoClose()).toEqual({ stayed: 4 });
  });

  it('three times: all of the Undo is stored, and it does not claim that nothing stayed', async () => {
    const { app, old, groupId, undoClose } = await closedAccount();
    const mend = failReads(app.storage, GROUP_READ, 3, 1);
    await expect(undoClose()).rejects.toBeInstanceOf(UncheckedSaveError);
    mend();
    expect(await outcome(app, groupId)).toMatchObject({
      closed: false,
      waiting: idsOf(old),
      bin: [],
    });
  });
});

it('puts a deleted Goal back as it was though Installments stayed', async () => {
  const goal = testGoal();
  const waiting = testEntry({
    id: 'for-goal' as EntryId,
    accountId: account.id,
    goalId: goal.id,
    status: 'scheduled',
  });
  const goalPayload = async (app: LoanApp) =>
    (await listAllBinItems(app.storage)).find(({ itemType }) => itemType === 'goal')?.payload;
  let before: unknown;
  const { app, undoClose } = await closedAccount({
    prepare: async (opened) => {
      const bundle = buildDeleteBundle(
        [{ type: 'goal', goal, entries: [waiting] }],
        utcMillis(Date.now()),
        'goal-group',
      );
      await opened.storage.transaction([goalStatement(goal), createEntryStatement(waiting)]);
      await opened.storage.transaction(deleteBundleStatements(bundle));
      before = await goalPayload(opened);
    },
  });
  expect(before).toMatchObject({ entries: [{ id: 'for-goal' }] });
  expect(await goalPayload(app)).toMatchObject({ entries: [] });
  await respread(app);
  expect(await undoClose()).toEqual({ stayed: 4 });
  expect(await goalPayload(app)).toEqual(before);
});

it('never brings two plans back when the Respread before the close is undone in between', async () => {
  const respreads: Awaited<ReturnType<LoanApp['hooks']['current']['respread']['mutateAsync']>>[] =
    [];
  const { app, old, groupId, undoClose } = await closedAccount({
    prepare: async ({ add, hooks }) => {
      await add(lent('more', 50000));
      wait();
      respreads.push(await act(() => hooks.current.respread.mutateAsync({ loanId: LOAN })));
    },
  });
  const [last] = respreads;
  if (last?.kind !== 'done') throw new Error('not respread');
  wait();
  await act(() => app.hooks.current.undoAction.mutateAsync(last.undo));
  expect(await undoClose()).toEqual({ stayed: 0 });
  expect(await outcome(app, groupId)).toMatchObject({ waiting: idsOf(old), waitingSum: 150000 });
});

it('restores a row held back on its own once the newer Installments are deleted', async () => {
  const { app, old, groupId, undoClose } = await closedAccount();
  const [first] = old;
  await respread(app);
  await undoClose();
  expect(await app.restoreOne(first?.id ?? '')).toEqual({
    kind: 'refused',
    check: { kind: 'loan-refused', reason: 'other-plan' },
  });
  const newer = await waitingRows(app);
  expect(newer).toHaveLength(4);
  wait();
  await app.removeAs('newer', ...newer);
  wait();
  await app.restoreOne(first?.id ?? '');
  expect(await outcome(app, groupId)).toEqual({
    closed: false,
    waiting: idsOf(old.slice(0, 1)),
    waitingSum: 25000,
    bin: idsOf(old.slice(1)),
  });
});
