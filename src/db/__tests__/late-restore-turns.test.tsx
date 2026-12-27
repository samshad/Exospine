import { act, waitFor } from '@testing-library/react';
import { expect, it } from 'vitest';

import { openLoanApp, paid } from './undo-loan-setup';

/** The first read of a new plan: the Loan as it stands now. */
const PLAN_READ = 'FROM loans l LEFT JOIN entries';

/**
 * Two kept Restores on one Loan were both held back, and the new plan of the first cannot read:
 * `read` stands in for its answer until `mend`. The second waits for its turn behind it.
 */
async function firstPlanStuck(read: () => Promise<never>) {
  const app = await openLoanApp([]);
  for (const id of ['p1', 'p2']) {
    const row = paid(id, 10000);
    await app.add(row);
    await app.removeAs(`g-${id}`, row);
  }
  const works = app.storage.transaction.bind(app.storage);
  app.storage.transaction = () => Promise.reject(new Error('disk full'));
  for (const id of ['p1', 'p2']) {
    await expect(app.restoreOne(id)).rejects.toThrow('Not saved yet');
  }
  app.storage.transaction = works;
  await works([{ sql: 'UPDATE loans SET updated_at = updated_at + 1' }]);

  const reads = app.storage.query.bind(app.storage);
  let broken = true;
  let tried = 0;
  app.storage.query = (sql, params) => {
    if (!broken || !sql.includes(PLAN_READ)) return reads<never>(sql, params);
    tried += 1;
    return read();
  };
  await act(() => app.tracker.flush());
  await waitFor(() => {
    expect(tried).toBeGreaterThan(0);
    expect(app.countedUnsaved()).toBe(2);
  });
  return {
    app,
    mend: () => {
      broken = false;
    },
  };
}

const fails = () => Promise.reject(new Error('read failed'));

it('late Restores that wait behind a failed read all land, once, when the tab hands over', async () => {
  const { app, mend } = await firstPlanStuck(fails);
  mend();
  await app.handOver();
  expect(await app.entries()).toEqual(['p1', 'p2', 'start']);
  expect(await app.bin()).toEqual([]);
  expect(app.countedUnsaved()).toBe(0);
});

it('late Restores whose reads still fail at the handover are all counted as not saved', async () => {
  const { app } = await firstPlanStuck(fails);
  await app.handOver();
  expect(await app.entries()).toEqual(['start']);
  expect(await app.bin()).toEqual(['p1', 'p2']);
  expect(app.countedUnsaved()).toBe(2);
});

it('a late Restore that nobody could check does not stop the one behind it', async () => {
  const { app, mend } = await firstPlanStuck(fails);
  await waitFor(
    () => {
      expect(app.lateRestores).toEqual([{ kind: 'unchecked' }]);
    },
    { timeout: 4000 },
  );
  mend();
  await app.handOver();
  expect(await app.entries()).toEqual(['p2', 'start']);
  expect(await app.bin()).toEqual(['p1']);
  expect(app.countedUnsaved()).toBe(1);
});

it('late Restores behind a read that never answers are counted, and never written, once the tab stops', async () => {
  let answer: () => void = () => undefined;
  const { app, mend } = await firstPlanStuck(
    () =>
      new Promise<never>((_, reject) => {
        answer = () => {
          reject(new Error('too late'));
        };
      }),
  );
  act(() => {
    app.tracker.stop();
  });
  expect(app.countedUnsaved()).toBe(2);
  mend();
  await act(async () => {
    answer();
    await app.tracker.finish();
  });
  expect(await app.entries()).toEqual(['start']);
  expect(await app.bin()).toEqual(['p1', 'p2']);
  expect(app.countedUnsaved()).toBe(2);
});
