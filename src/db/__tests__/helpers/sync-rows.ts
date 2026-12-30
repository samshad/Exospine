/** The rows of the table of plan §10 that task 3 covers, each with what must hold at its end. */
import { expect } from 'vitest';

import { entryIds, holdings, uploadedIds } from './sync-data';
import type { Row } from './sync-cuts';
import type { Device, World } from './sync-devices';
import {
  bothHave,
  deviceEpochs,
  epochMarker,
  joinChoice,
  numbered,
  removedElsewhere,
  restoredElsewhere,
  safetyFiles,
  safetyIds,
  untouched,
} from './sync-scenarios';

/** Both Devices hold `ids`, equal in every column, and Drive has one file of each with them. */
async function settledOn(world: World, a: Device, b: Device, ids: readonly string[]) {
  expect(await bothHave(a, b)).toEqual([ids, ids]);
  expect(await holdings(a)).toEqual(await holdings(b));
  expect(await uploadedIds(world.drive, a)).toEqual(ids);
  expect(await uploadedIds(world.drive, b)).toEqual(ids);
}

/** At least one Safety Backup, and every one is a whole copy of what was there before. */
function savedCopies(world: World, ids: readonly string[]) {
  const copies = safetyIds(world.drive);
  expect(copies.length).toBeGreaterThan(0);
  for (const copy of copies) expect(copy).toEqual(ids);
}

export const COMBINE: Row = {
  setUp: joinChoice,
  act: (b) => b.database.sync.combine(),
  before: ['tea'],
  after: ['rent', 'tea'],
  async done(world, a, b) {
    await settledOn(world, a, b, ['rent', 'tea']);
    expect(b.status().notices).toEqual([]);
    expect(safetyFiles(world.drive)).toEqual([]);
  },
};

export const REPLACE: Row = {
  setUp: joinChoice,
  act: (b) => b.database.sync.replace(),
  before: ['tea'],
  after: ['rent'],
  async done(world, a, b) {
    await settledOn(world, a, b, ['rent']);
    // The plan is silent on a notice after Replace; the question itself must be gone.
    expect(b.status().notices.map((one) => one.kind)).not.toContain('join-choice');
    savedCopies(world, ['tea']);
  },
};

export const UNTOUCHED: Row = {
  setUp: untouched,
  act: (b) => b.connect(),
  before: [],
  after: ['rent'],
  async done(world, a, b) {
    await settledOn(world, a, b, ['rent']);
    expect(b.status().notices).toEqual([]);
    expect(safetyFiles(world.drive)).toEqual([]);
  },
};

const TOTAL = numbered(22);
const LEFT = TOTAL.slice(21);

const braked = async (world: World) => {
  const made = await removedElsewhere(world, 22, 21);
  await made.b.check();
  return made;
};

export const APPLY: Row = {
  setUp: braked,
  act: (b) => b.database.sync.applyDeletions(),
  before: TOTAL,
  after: LEFT,
  async done(world, a, b) {
    await settledOn(world, a, b, LEFT);
    savedCopies(world, TOTAL);
    expect(b.status().notices.filter((one) => one.kind === 'brake')).toEqual([]);
  },
};

export const KEEP: Row = {
  setUp: braked,
  act: (b) => b.database.sync.keepItems(),
  before: TOTAL,
  after: TOTAL,
  async done(world, a, b) {
    await settledOn(world, a, b, TOTAL);
    expect(b.status().notices).toEqual([]);
    expect(await entryIds(a)).toHaveLength(22);
  },
};

export const TAKE_OVER: Row = {
  setUp: restoredElsewhere,
  act: (b) => b.check(),
  before: ['later', 'old'],
  after: ['old'],
  async done(world, a, b) {
    await settledOn(world, a, b, ['old']);
    const marker = epochMarker(world.drive);
    expect(marker).toHaveLength(1);
    expect(marker[0]?.epoch).toBe(1);
    const place = { epoch: '1', restoreId: marker[0]?.restoreId };
    expect(deviceEpochs(world.drive)).toEqual([place, place]);
    // The Restore's own copy of `a` holds the same two Entries as the take-over's of `b`.
    savedCopies(world, ['later', 'old']);
    expect(b.status().notices).toMatchObject([{ kind: 'restored' }]);
  },
};
