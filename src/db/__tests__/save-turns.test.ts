// @vitest-environment node
import type { AccountId, BudgetId, GoalId } from '@/domain';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { DbClient, Statement } from '../client/db-client';
import { RefusedWriteError } from '../client/refused-write-error';
import { saveKeys } from '../save/save-keys';
import { createSaveTracker } from '../save/save-tracker';
import { createMemoryStorage } from '../testing/memory-storage';

/** A changed Account waits its turn behind all else that is unsaved (#700). */
const account = (id: string) => saveKeys.accountUpdate(id as AccountId);
const other = saveKeys.preference('other');
const stmt = (sql: string): Statement => ({ sql });

/** A tracker over storage that fails the SQL in `failing`; `saved` is the order it stored in. */
function stage(...failing: string[]) {
  const saved: string[] = [];
  const broken = new Set(failing);
  const refused = new Set<string>();
  const client: DbClient = {
    query: () => Promise.resolve([]),
    transaction: (statements) => {
      const sql = statements.map((one) => one.sql).join(';');
      if (refused.has(sql))
        return Promise.reject(
          new RefusedWriteError({
            code: 'account-gone',
            item: { type: 'loan', name: 'Car' },
            others: 0,
          }),
        );
      if (broken.has(sql)) return Promise.reject(new Error('disk full'));
      saved.push(sql);
      return Promise.resolve();
    },
    close: () => Promise.resolve(),
  };
  const tracker = createSaveTracker({ client, storage: createMemoryStorage() });
  const unsaved = () => tracker.getState().unsavedCount;
  return { tracker, saved, broken, refused, unsaved };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('the turn of a changed Account', () => {
  it('is never held back by another changed Account', async () => {
    const { tracker, saved, broken, unsaved } = stage('A', 'B');
    await tracker.write(account('a'), [stmt('A')]);
    await tracker.write(account('b'), [stmt('B')]);
    broken.delete('B');
    expect(await tracker.flush()).toBe(false);
    expect(saved).toEqual(['B']);
    broken.delete('A');
    expect(await tracker.flush()).toBe(true);
    expect([saved, unsaved()]).toEqual([['B', 'A'], 0]);
  });

  it('is the turn of a changed Goal too', async () => {
    const { tracker, saved, broken, unsaved } = stage('G', 'B');
    await tracker.write(saveKeys.goalUpdate('g' as GoalId), [stmt('G')]);
    await tracker.write(other, [stmt('B')]);
    broken.delete('G');
    // It was written first and can be stored, but the other change still waits.
    expect(await tracker.flush()).toBe(false);
    expect(saved).toEqual([]);
    broken.delete('B');
    expect(await tracker.flush()).toBe(true);
    expect([saved, unsaved()]).toEqual([['B', 'G'], 0]);
  });

  it('is the turn of a limit mode switch beside a changed Goal: neither holds the other', async () => {
    const { tracker, saved, broken, unsaved } = stage('G', 'S', 'L');
    await tracker.write(saveKeys.goalUpdate('g' as GoalId), [stmt('G')]);
    await tracker.write(saveKeys.budgetLimitMode('b' as BudgetId), [stmt('S')]);
    await tracker.write(saveKeys.budgetAction('limit'), [stmt('L')]);
    broken.delete('S');
    // The limit still waits, so the switch does too.
    expect(await tracker.flush()).toBe(false);
    expect(saved).toEqual([]);
    broken.delete('L');
    expect(await tracker.flush()).toBe(false);
    expect(saved).toEqual(['L', 'S']);
    broken.delete('G');
    expect(await tracker.flush()).toBe(true);
    expect([saved, unsaved()]).toEqual([['L', 'S', 'G'], 0]);
  });

  it('comes in the same pass, after the change it waited for', async () => {
    const { tracker, saved, broken } = stage('A', 'B');
    await tracker.write(account('a'), [stmt('A')]);
    await tracker.write(other, [stmt('B')]);
    broken.clear();
    expect(await tracker.flush()).toBe(true);
    expect(saved).toEqual(['B', 'A']);
  });

  it('comes once the other change is dropped as refused or replaced by a good one', async () => {
    const { tracker, saved, broken } = stage('A', 'B');
    await tracker.write(account('a'), [stmt('A')]);
    await tracker.write(other, [stmt('B')]);
    broken.delete('A');
    expect(await tracker.write(other, [stmt('C')])).toEqual({ saved: true });
    expect(saved).toEqual(['C', 'A']);
  });

  it('does not delay a Restore, which is tried while the Account still waits', async () => {
    const { tracker, saved, unsaved } = stage('A', 'B');
    await tracker.write(other, [stmt('B')]);
    await tracker.write(account('a'), [stmt('A')]);
    expect(await tracker.write(saveKeys.backupRestore, [stmt('R')])).toEqual({ saved: true });
    expect([saved, unsaved()]).toEqual([['R'], 2]);
  });

  it('does not delay a clear, which drops the waiting Account change', async () => {
    const { tracker, saved, broken, unsaved } = stage('A', 'B');
    await tracker.write(other, [stmt('B')]);
    await tracker.write(account('a'), [stmt('A')]);
    expect(await tracker.write(saveKeys.deviceClear, [stmt('X')])).toEqual({ saved: true });
    broken.clear();
    await tracker.flush();
    expect([saved, unsaved()]).toEqual([['X'], 0]);
  });
});

describe('the turn of a changed Goal that is being deleted', () => {
  const edit = (id: string) => saveKeys.goalUpdate(id as GoalId);
  const remove = (id: string) => saveKeys.goalDelete(id as GoalId);

  it('is directly before its Delete, after the other change between them', async () => {
    const { tracker, saved, broken, unsaved } = stage('G', 'B', 'D');
    await tracker.write(edit('g'), [stmt('G')]);
    await tracker.write(other, [stmt('B')]);
    await tracker.write(remove('g'), [stmt('D')]);
    broken.clear();
    expect(await tracker.flush()).toBe(true);
    expect([saved, unsaved()]).toEqual([['B', 'G', 'D'], 0]);
  });

  it('waits with its Delete while another change stays unsaved', async () => {
    const { tracker, saved, broken, unsaved } = stage('G', 'B', 'D');
    await tracker.write(edit('g'), [stmt('G')]);
    await tracker.write(other, [stmt('B')]);
    await tracker.write(remove('g'), [stmt('D')]);
    broken.delete('G');
    broken.delete('D');
    expect(await tracker.flush()).toBe(false);
    expect([saved, unsaved()]).toEqual([[], 3]);
    broken.delete('B');
    expect(await tracker.flush()).toBe(true);
    expect(saved).toEqual(['B', 'G', 'D']);
  });

  it('is stored before its Delete for each of two Goals, in one pass', async () => {
    const { tracker, saved, broken, unsaved } = stage('G', 'H', 'D', 'E');
    await tracker.write(edit('g'), [stmt('G')]);
    await tracker.write(edit('h'), [stmt('H')]);
    await tracker.write(remove('g'), [stmt('D')]);
    await tracker.write(remove('h'), [stmt('E')]);
    broken.clear();
    expect(await tracker.flush()).toBe(true);
    expect([saved, unsaved()]).toEqual([['G', 'D', 'H', 'E'], 0]);
  });

  const beside = () => [account('a'), saveKeys.categoryKind('c')] as const;

  it('does not hold back a changed Account or a Kind switch while it waits', async () => {
    const { tracker, saved, broken } = stage('G', 'D', 'A', 'K');
    const [a, k] = beside();
    await tracker.write(edit('g'), [stmt('G')]);
    await tracker.write(remove('g'), [stmt('D')]);
    await tracker.write(a, [stmt('A')]);
    await tracker.write(k, [stmt('K')]);
    broken.delete('A');
    broken.delete('K');
    expect(await tracker.flush()).toBe(false);
    expect(saved).toEqual(['A', 'K']);
  });

  it('is not held back by a changed Account or a Kind switch that waits', async () => {
    const { tracker, saved, broken } = stage('G', 'D', 'A', 'K');
    const [a, k] = beside();
    await tracker.write(a, [stmt('A')]);
    await tracker.write(k, [stmt('K')]);
    await tracker.write(edit('g'), [stmt('G')]);
    await tracker.write(remove('g'), [stmt('D')]);
    broken.delete('G');
    broken.delete('D');
    expect(await tracker.flush()).toBe(false);
    expect(saved).toEqual(['G', 'D']);
  });

  it('leaves its Delete an ordinary change once the edit is refused for good', async () => {
    const { tracker, saved, broken, refused, unsaved } = stage('G', 'D');
    await tracker.write(edit('g'), [stmt('G')]);
    await tracker.write(remove('g'), [stmt('D')]);
    refused.add('G');
    // The changed Account is free to be stored, and waits: an ordinary Delete is still unsaved.
    await tracker.write(account('a'), [stmt('A')]);
    await tracker.flush();
    expect([saved, unsaved()]).toEqual([[], 2]);
    broken.clear();
    expect(await tracker.flush()).toBe(true);
    expect(saved).toEqual(['D', 'A']);
  });

  it('does not move the edit of another Goal, which still goes last', async () => {
    const { tracker, saved, broken } = stage('G', 'H', 'B', 'D');
    await tracker.write(edit('h'), [stmt('H')]);
    await tracker.write(edit('g'), [stmt('G')]);
    await tracker.write(other, [stmt('B')]);
    await tracker.write(remove('g'), [stmt('D')]);
    broken.clear();
    expect(await tracker.flush()).toBe(true);
    expect(saved).toEqual(['B', 'H', 'G', 'D']);
  });

  it('is tried once in a pass: the Delete goes through when that try fails', async () => {
    const { tracker, saved, broken, unsaved } = stage('G', 'D');
    await tracker.write(edit('g'), [stmt('G')]);
    broken.delete('D');
    await tracker.write(remove('g'), [stmt('D')]);
    expect([saved, unsaved()]).toEqual([['D'], 1]);
  });
});
