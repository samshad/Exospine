/**
 * Plan §10, "Save waiting in the Save Tracker: the action waits for `settle`, else does not start",
 * for a save that never answers. Boss Man's decision (QA Lead 4): give up after 10 s, "and once it
 * has given up, nothing of that action may still run later, also when the save answers after all".
 */
import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  ClearSafetyBackupError,
  SavingClearError,
  useClearDevice,
} from '../hooks/use-clear-device';
import { wrapperFor } from '../testing/query-wrapper';
import { amountsOf, copyIds, expectStanding, standingOf } from './helpers/sync-actions';
import { changesWaiting } from './helpers/sync-clear';
import { holdings } from './helpers/sync-data';
import { createWorld } from './helpers/sync-devices';
import { answerAfterGivingUp, hangSave, muchLater } from './helpers/sync-hang';
import { filed, HANG_CASES } from './helpers/sync-hang-cases';
import { epochMarker, noticeKinds } from './helpers/sync-scenarios';

const world = createWorld();
beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  world.end();
  vi.useRealTimers();
});

describe('§10 a save that never answers: the action gives up, and stays given up', () => {
  it.each(HANG_CASES)('$name', async (row) => {
    const { a, b, press, downloaded } = await row.setUp(world);
    const hung = await hangSave(b);
    const before = await standingOf(world, b);
    const other = await holdings(a);
    const money = { b: await amountsOf(b), a: await amountsOf(a) };
    const marker = epochMarker(world.drive);
    const notices = noticeKinds(b);
    const { tie } = b.status();
    const signedIn = () => {
      expect(b.login.count('signOut')).toBe(0);
      expect(b.status()).toMatchObject({ job: null, tie });
    };

    row.givenUp(await answerAfterGivingUp(press));

    // Nothing changed: no Safety Backup, Drive, marker, both Devices, session, question.
    await expectStanding(world, b, before);
    expect(await holdings(a)).toEqual(other);
    expect(downloaded).not.toHaveBeenCalled();
    expect(noticeKinds(b)).toEqual(notices);
    signedIn();

    await hung.answer();
    await muchLater(() => world.settle());

    // Only the late save happened: stored, and uploaded as any save.
    const withLate = { ...money.b, three: 975 };
    expect(await amountsOf(b)).toEqual(withLate);
    expect([...copyIds(world)]).toEqual(before.copies);
    expect(epochMarker(world.drive)).toEqual(marker);
    expect(downloaded).not.toHaveBeenCalled();
    expect(noticeKinds(b)).toEqual(notices);
    signedIn();
    if (row.uploads) {
      expect(await filed(world, b)).toEqual(withLate);
      expect(await amountsOf(a)).toEqual({ ...money.a, ...withLate });
    } else {
      expect((await standingOf(world, b)).files).toEqual(before.files);
      expect(await holdings(a)).toEqual(other);
    }

    await row.before2?.({ a, b });
    const old = copyIds(world);
    const answer = await press();
    await b.quiet();
    await world.settle();

    await row.done(world, { a, b }, answer, old);
  });
});

describe('§10 Clear This Device beside a hanging save never offers to go on without a copy', () => {
  it.each(['Drive takes a copy', 'Drive is full'])('%s', async (drive) => {
    const { b } = await changesWaiting(world);
    const hung = await hangSave(b);
    if (drive === 'Drive is full') world.drive.failNext('create', 'full');
    const { result } = renderHook(() => useClearDevice(), {
      wrapper: wrapperFor(b.database, b.queryClient),
    });

    const answer = await answerAfterGivingUp(() =>
      result.current.mutateAsync().then(
        () => null,
        (error: unknown) => error,
      ),
    );

    expect(answer).toBeInstanceOf(SavingClearError);
    expect(answer).not.toBeInstanceOf(ClearSafetyBackupError);
    await hung.answer();
    await b.quiet();
    expect(await amountsOf(b)).toEqual({ mine: 725, old: 1200, three: 975 });
  });
});
