/** The rows of the table of plan §10 that task 3 covers. */
import { expect } from 'vitest';

import type { Items, Row } from './sync-row';
import {
  joinChoiceAfterRestore,
  noticeKinds,
  numberedItems,
  removedElsewhere,
  restoredElsewhere,
  untouchedAfterRestore,
} from './sync-scenarios';

const RENT: Items = { rent: 1100 };
const TEA: Items = { tea: 1200 };
const BOTH: Items = { ...RENT, ...TEA };

export const COMBINE: Row = {
  setUp: joinChoiceAfterRestore,
  act: [{ on: 'b', run: (b) => b.database.sync.combine() }],
  faulted: 'b',
  before: { a: RENT, b: TEA },
  after: { a: BOTH, b: BOTH },
  question: 'join-choice',
  epoch: 1,
  safety: [],
  steps: { requests: 8, writes: 3 },
  done(_, { b }) {
    expect(b.status().notices).toEqual([]);
  },
};

export const REPLACE: Row = {
  setUp: joinChoiceAfterRestore,
  act: [{ on: 'b', run: (b) => b.database.sync.replace() }],
  faulted: 'b',
  before: { a: RENT, b: TEA },
  after: { a: RENT, b: RENT },
  question: 'join-choice',
  epoch: 1,
  safety: [{ reason: 'replace', of: 'b' }],
  steps: { requests: 9, writes: 3 },
  // The plan is silent on a notice after Replace; the question itself must be gone.
  done(_, { b }) {
    expect(noticeKinds(b)).not.toContain('join-choice');
  },
};

export const UNTOUCHED: Row = {
  setUp: untouchedAfterRestore,
  act: [{ on: 'b', run: (b) => b.connect() }],
  faulted: 'b',
  before: { a: RENT, b: {} },
  after: { a: RENT, b: RENT },
  question: null,
  epoch: 1,
  safety: [],
  steps: { requests: 8, writes: 3 },
  done(_, { b }) {
    expect(b.status().notices).toEqual([]);
  },
};

const TOTAL = numberedItems(22);
const LEFT = numberedItems(1, 22);

const braked: Row['setUp'] = async (world) => {
  const { a, b } = await removedElsewhere(world, 22, 21);
  await b.check();
  return { a, b };
};

export const APPLY: Row = {
  setUp: braked,
  act: [{ on: 'b', run: (b) => b.database.sync.applyDeletions() }],
  faulted: 'b',
  before: { a: LEFT, b: TOTAL },
  after: { a: LEFT, b: LEFT },
  question: 'brake',
  epoch: 0,
  safety: [{ reason: 'brake', of: 'b' }],
  steps: { requests: 6, writes: 2 },
  done(_, { b }) {
    expect(noticeKinds(b)).not.toContain('brake');
  },
};

export const KEEP: Row = {
  setUp: braked,
  act: [{ on: 'b', run: (b) => b.database.sync.keepItems() }],
  faulted: 'b',
  before: { a: LEFT, b: TOTAL },
  after: { a: TOTAL, b: TOTAL },
  question: 'brake',
  epoch: 0,
  safety: [],
  steps: { requests: 6, writes: 2 },
  async done(_, { a, b }) {
    expect(b.status().notices).toEqual([]);
    // §4 Keep them: the matching Recently Deleted copies go.
    for (const device of [a, b]) {
      expect(await device.query('SELECT group_id FROM recently_deleted')).toEqual([]);
    }
  },
};

const OLD: Items = { old: 1100 };

export const TAKE_OVER: Row = {
  setUp: restoredElsewhere,
  act: [{ on: 'b', run: (b) => b.check() }],
  faulted: 'b',
  before: { a: OLD, b: { ...OLD, later: 1200, mine: 1300 } },
  after: { a: OLD, b: OLD },
  question: null,
  epoch: 1,
  // `mine` never left `b`, so only the take-over's own copy can hold it.
  safety: [{ reason: 'take-over', of: 'b' }],
  steps: { requests: 11, writes: 2 },
  done(_, { b }) {
    expect(b.status().notices).toMatchObject([{ kind: 'restored' }]);
  },
};
