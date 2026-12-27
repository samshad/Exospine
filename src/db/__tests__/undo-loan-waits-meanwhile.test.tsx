/** What happened while an Undo of deleted Loan rows waited: what is left comes back, and nothing is counted as lost that is not. */
import { describe, expect, it } from 'vitest';

import { createEntryStatement } from '../repositories/entries-repository';
import { paid } from './undo-loan-setup';
import { deleted } from './undo-loan-waits-setup';

/** Two deleted payments of one action that both fit; `inserted` lists each time a row came back. */
async function open() {
  const setup = await deleted({ g: [paid('a', 20000), paid('b', 20000)] });
  await setup.meanwhile(
    { sql: 'CREATE TABLE inserted (id TEXT)' },
    {
      sql: `CREATE TRIGGER count_inserts AFTER INSERT ON entries
            BEGIN INSERT INTO inserted VALUES (NEW.id); END`,
    },
  );
  const inserted = async () =>
    (await setup.app.storage.query<{ id: string }>('SELECT id FROM inserted ORDER BY id')).map(
      ({ id }) => id,
    );
  return { ...setup, inserted };
}

// A second insert of a row could only fail the whole write (its id is the key), never double it.
// At a handover a change that is known not to be written stays counted, for the next start.
describe.each([['a retry'], ['"Use here"']])('tried again by %s', (by) => {
  const again = ({ app, flush }: Awaited<ReturnType<typeof open>>) =>
    by === 'a retry' ? flush() : app.handOver();

  it.each([[['a']], [['b']], [['a', 'b']]])(
    'restored in Recently Deleted meanwhile (%j): the rest comes back, nothing failed',
    async (ids) => {
      const setup = await open();
      const { app, keep, restoredMeanwhile, inserted } = setup;
      await keep('g');
      for (const id of ids) await restoredMeanwhile('g', id);
      await again(setup);
      expect(await inserted()).toEqual(['a', 'b']);
      expect(await app.entries()).toEqual(['a', 'b', 'first', 'start']);
      expect(await app.bin()).toEqual([]);
      expect(app.late).toEqual([]);
      expect(app.countedUnsaved()).toBe(0);
    },
  );

  it('written, but its answer was lost: tried once more, nothing failed', async () => {
    const setup = await open();
    const { app, undo, beforeEachWrite, inserted } = setup;
    const works = app.storage.transaction.bind(app.storage);
    app.storage.transaction = async (statements) => {
      await works(statements);
      throw new Error('answer lost');
    };
    await expect(undo('g')).rejects.toThrow('Not saved yet');
    app.storage.transaction = works;
    const writes = beforeEachWrite(() => Promise.resolve());
    await again(setup);
    expect(writes()).toBe(1);
    expect(await inserted()).toEqual(['a', 'b']);
    expect(await app.bin()).toEqual([]);
    expect(app.late).toEqual([]);
    expect(app.countedUnsaved()).toBe(0);
  });
});

it('the Loan was settled meanwhile: nothing comes back, and it says why once', async () => {
  const { app, keep, flush, meanwhile, inserted } = await open();
  await keep('g');
  await meanwhile(createEntryStatement(paid('rest', 50000)));
  await flush();
  expect(await inserted()).toEqual(['rest']);
  expect(await app.bin()).toEqual(['a', 'b']);
  expect(app.late).toMatchObject([{ kind: 'failed', error: { refusal: 'settled', items: 2 } }]);
});

it('"Use here" while it waits writes it once', async () => {
  const { app, keep, inserted } = await open();
  await keep('g');
  await app.handOver();
  expect(await inserted()).toEqual(['a', 'b']);
  expect(await app.bin()).toEqual([]);
  expect(app.countedUnsaved()).toBe(0);
});

it.each([
  ['no longer fits', 50000, ['rest']],
  ['still fits, planned again', 10000, ['a', 'b', 'rest']],
])('"Use here" while it waits and %s', async (_, cents, back) => {
  const { app, keep, meanwhile, inserted } = await open();
  await keep('g');
  await meanwhile(createEntryStatement(paid('rest', cents)));
  await app.handOver();
  expect(await inserted()).toEqual(back);
  // What did not come back is told at the next start.
  expect(app.countedUnsaved()).toBe(back.includes('a') ? 0 : 1);
});

it('"Use here" while storage still refuses never writes it, and the next start tells', async () => {
  const { app, keep, beforeEachWrite, inserted } = await open();
  await keep('g');
  beforeEachWrite(() => Promise.reject(new Error('disk full')));
  await app.handOver();
  expect(await inserted()).toEqual([]);
  expect(await app.bin()).toEqual(['a', 'b']);
  expect(app.countedUnsaved()).toBe(1);
});
