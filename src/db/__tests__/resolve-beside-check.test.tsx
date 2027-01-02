/** QA facts R2-1, 5: the check after the write of Mark paid, Skip or Undo cannot read. */
import { afterEach, describe, expect, it } from 'vitest';

import { links, NEIGHBOUR_LINK } from './helpers/attachment-saves-rows';
import type { Saves } from './helpers/attachment-saves';
import {
  afterwards,
  book,
  next,
  openBills,
  paid,
  readsFailAfterWrite,
  rent,
  resolvePress,
  skipped,
  undoPress,
  waiting,
  withNeighbour,
} from './helpers/resolve-beside-undo';
import { createWorld } from './helpers/sync-devices';

const world = createWorld();
afterEach(() => {
  world.end();
});

const resolved = (action: 'pay' | 'skip') => (app: Saves) =>
  Promise.resolve(() => resolvePress(app, action));

const PRESSES = [
  {
    press: 'Mark paid',
    prepare: resolved('pay'),
    planned: { undo: [expect.anything() as unknown], settled: [] },
    stored: withNeighbour(paid(), next()),
  },
  {
    press: 'Skip',
    prepare: resolved('skip'),
    planned: { undo: [expect.anything() as unknown], settled: [] },
    stored: withNeighbour(skipped(), next()),
  },
  {
    press: 'Undo',
    prepare: async (app: Saves) => {
      const done = await resolvePress(app, 'pay');
      expect(done.error).toBeNull();
      expect(await book(app)).toEqual(withNeighbour(paid(), next()));
      return () => undoPress(app, done.answer);
    },
    planned: { undone: 1, refused: [] },
    stored: withNeighbour(waiting()),
  },
];

/** `times`: how many reads fail after the write. A check tries three times. */
const READS = [
  { reads: 'never work', times: Number.MAX_SAFE_INTEGER, mark: { unchecked: true }, atLeast: 3 },
  { reads: 'fail once, then work', times: 1, mark: {}, atLeast: 1 },
];

describe.each(READS)('reads after the write $reads', ({ times, mark, atLeast }) => {
  it.each(PRESSES)(
    '$press answers what it wrote, once',
    async ({ prepare, planned, stored }) => {
      const app = await openBills(world, rent());
      const work = await prepare(app);
      const reads = readsFailAfterWrite(app, times);

      const { error, answer } = await work();

      expect(reads.writes()).toBe(1);
      expect(reads.failed()).toBeGreaterThanOrEqual(atLeast);
      expect(error).toBeNull();
      expect(answer).toStrictEqual({ ...planned, ...mark });
      reads.repair();
      await afterwards(app);
      expect(reads.writes()).toBe(1);
      expect(await book(app)).toEqual(stored);
      expect(await links(app.device)).toEqual([NEIGHBOUR_LINK]);
    },
    30_000,
  );
});
