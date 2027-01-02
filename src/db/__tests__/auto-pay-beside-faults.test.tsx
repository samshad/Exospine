/**
 * Auto-pay beside a changed bill when storage or a read fails (QA facts R2-1, 4, 5, 6 and "the
 * second try is held back too"). The bill of 45.00 due 5 Dec is made newer, as "Rent", between the
 * run's read and its write. Today is 10 Dec 2026.
 */
import { isRetryingSave, UncheckedSaveError } from '@/shared/lib/retrying-save';
import { waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { line, withNeighbour } from './helpers/auto-pay-beside';
import { type Faulty, openFaulty } from './helpers/auto-pay-beside-faults';
import { goalSetUp, inflow, savedLine } from './helpers/auto-pay-beside-goal';
import { createWorld } from './helpers/sync-devices';
import { amountOf, bill } from './schedule-fixtures';

const world = createWorld();
afterEach(() => {
  world.end();
});

const rent = () => bill('e1', '2026-12-05', { title: 'Bill', amount: amountOf(4500) });
const gym = () => bill('e2', '2026-12-06', { title: 'Gym', amount: amountOf(2000) });

const RENT_READ = line('Bill', 'scheduled', 4500, '2026-12-05');
const RENT_WAITS = line('Rent', 'scheduled', 4500, '2026-12-05');
const RENT_PAID = [
  line('Rent', 'posted', 4500, '2026-12-05'),
  line('Rent', 'scheduled', 4500, '2027-01-05'),
];
const GYM_WAITS = line('Gym', 'scheduled', 2000, '2026-12-06');
const GYM_PAID = [
  line('Gym', 'posted', 2000, '2026-12-06'),
  line('Gym', 'scheduled', 2000, '2027-01-06'),
];

/** The run had read the bills, and stored nothing, when `e1` was made newer. */
function expectBetween(app: Faulty, before: string[]) {
  expect(app.moments[0]?.reads).toBeGreaterThan(0);
  expect(app.moments[0]?.money).toEqual(before);
}

/** The next run pays `paid` bills, and one more pays nothing: everything is stored once. */
async function expectNextRun(app: Faulty, paid: number, stored: string[], goalStops = 0) {
  expect((await app.run()).answer).toEqual({ paid, goalStops });
  expect(await app.money()).toEqual(stored);
  expect((await app.run()).answer).toEqual({ paid: 0, goalStops: 0 });
  expect(await app.money()).toEqual(stored);
  expect(app.unsaved()).toBe(0);
}

describe('a bill made newer again before the second write', () => {
  it('is not counted while it stays scheduled, and the next run pays it once', async () => {
    const app = await openFaulty(world, [rent()]);
    app.newer(2);
    const ended = await app.run();

    expectBetween(app, withNeighbour(RENT_READ));
    // Before the second write the first had stored nothing.
    expect(app.moments[1]?.money).toEqual(withNeighbour(RENT_WAITS));
    expect(ended).toMatchObject({ answer: { paid: 0, goalStops: 0 }, writes: 2 });
    expect(await app.money()).toEqual(withNeighbour(RENT_WAITS));
    await expectNextRun(app, 1, withNeighbour(...RENT_PAID));
  });

  it('beside a second bill: only that one is counted', async () => {
    const app = await openFaulty(world, [rent(), gym()]);
    app.newer(2);
    const ended = await app.run();

    expectBetween(app, withNeighbour(RENT_READ, GYM_WAITS));
    expect(app.moments[1]?.money).toEqual(withNeighbour(RENT_WAITS, ...GYM_PAID));
    expect(ended).toMatchObject({ answer: { paid: 1, goalStops: 0 }, writes: 2 });
    expect(await app.money()).toEqual(withNeighbour(RENT_WAITS, ...GYM_PAID));
    await expectNextRun(app, 1, withNeighbour(...RENT_PAID, ...GYM_PAID));
  });

  it('a Contribution that reaches its Goal: the stop is counted only once it is stored', async () => {
    const { rows, more } = goalSetUp();
    const app = await openFaulty(world, rows, { more });
    const read = line('Save', 'scheduled', 50000, '2026-12-05', inflow);
    const stillWaits = line('Rent', 'scheduled', 50000, '2026-12-05', inflow);
    app.newer(2);
    const ended = await app.run();

    expectBetween(app, withNeighbour(savedLine, read));
    expect(app.moments[1]?.money).toEqual(withNeighbour(savedLine, stillWaits));
    expect(ended.answer).toEqual({ paid: 0, goalStops: 0 });
    expect(ended.writes).toBe(2);
    expect(await app.money()).toEqual(withNeighbour(savedLine, stillWaits));
    const paid = line('Rent', 'posted', 50000, '2026-12-05', inflow);
    await expectNextRun(app, 1, withNeighbour(savedLine, paid), 1);
  });
});

describe('the first write of the run fails, one bill held back and one paid', () => {
  it.each([
    { what: 'its answer is lost', done: true, atOnce: GYM_PAID },
    { what: 'storage keeps it and sends it later', done: false, atOnce: [GYM_WAITS] },
  ])('$what: no second try, and each bill is paid once', async ({ done, atOnce }) => {
    const app = await openFaulty(world, [rent(), gym()]);
    app.newer(1, () => {
      app.disk.failWrite({ done, matching: /\bentries\b/i });
    });
    const ended = await app.run();

    expectBetween(app, withNeighbour(RENT_READ, GYM_WAITS));
    expect(ended.answer).toBeNull();
    expect(isRetryingSave(ended.error)).toBe(true);
    expect(ended.writes).toBe(1);
    // Which write was hit: stored with its answer lost, or not stored at all.
    expect(await app.money()).toEqual(withNeighbour(RENT_WAITS, ...atOnce));

    await app.storageBack();
    await waitFor(() => {
      expect(app.unsaved()).toBe(0);
    });
    // The write that was kept carries the old plan: it does not pay the changed bill.
    expect(await app.money()).toEqual(withNeighbour(RENT_WAITS, ...GYM_PAID));
    await expectNextRun(app, 1, withNeighbour(...RENT_PAID, ...GYM_PAID));
  });
});

describe('the check after the first write cannot be read', () => {
  it('three times: the run ends with an error, and the next one pays what is left', async () => {
    const app = await openFaulty(world, [rent(), gym()]);
    let reads: ReturnType<Faulty['breakReads']> | undefined;
    // Every read of Entries, until repaired: one try of the check may ask more than once.
    app.newer(1, () => {
      reads = app.breakReads(Number.MAX_SAFE_INTEGER);
    });
    const ended = await app.run();

    expectBetween(app, withNeighbour(RENT_READ, GYM_WAITS));
    expect(reads?.failed()).toBeGreaterThanOrEqual(3);
    expect(ended.answer).toBeNull();
    expect(ended.error).toBeInstanceOf(UncheckedSaveError);
    expect(ended.writes).toBe(1);
    expect(await app.money()).toEqual(withNeighbour(RENT_WAITS, ...GYM_PAID));
    reads?.repair();
    await expectNextRun(app, 1, withNeighbour(...RENT_PAID, ...GYM_PAID));
  }, 30_000);

  it('once (twin): the run answers as usual and pays both', async () => {
    const app = await openFaulty(world, [rent(), gym()]);
    let reads: ReturnType<Faulty['breakReads']> | undefined;
    app.newer(1, () => {
      reads = app.breakReads(1);
    });
    const ended = await app.run();

    expectBetween(app, withNeighbour(RENT_READ, GYM_WAITS));
    expect(reads?.failed()).toBe(1);
    expect(ended).toMatchObject({ answer: { paid: 2, goalStops: 0 }, error: null, writes: 2 });
    await expectNextRun(app, 0, withNeighbour(...RENT_PAID, ...GYM_PAID));
  }, 30_000);
});

describe('one bill stored by the first try, the second write refused', () => {
  it('ends with an error, shows the stored one, and pays the other one later', async () => {
    const app = await openFaulty(world, [rent(), gym()], { list: true });
    const other = 'Other posted 777 2026-11-03';
    await waitFor(() => {
      expect(app.shown()).toContain(other);
    });
    expect(app.shown()).not.toContain('Gym posted 2000 2026-12-06');
    app.newer(1, () => {
      app.disk.failWrite({ skip: 1, matching: /\bentries\b/i });
    });
    const ended = await app.run();

    expectBetween(app, withNeighbour(RENT_READ, GYM_WAITS));
    expect(ended.answer).toBeNull();
    expect(isRetryingSave(ended.error)).toBe(true);
    expect(ended.writes).toBe(2);
    expect(await app.money()).toEqual(withNeighbour(RENT_WAITS, ...GYM_PAID));
    await waitFor(() => {
      expect(app.shown()).toContain('Gym posted 2000 2026-12-06');
    });
    expect(app.shown()).not.toContain('Rent posted 4500 2026-12-05');

    await expectNextRun(app, 1, withNeighbour(...RENT_PAID, ...GYM_PAID));
    // The refused write is sent at last, if storage still keeps it: nothing is paid twice.
    await app.storageBack();
    expect(await app.money()).toEqual(withNeighbour(...RENT_PAID, ...GYM_PAID));
    expect(app.unsaved()).toBe(0);
  });
});
