/**
 * SRS 02 §5.3 rule 12: a Device behind the erased marker stops all Drive writes, Safety Backups
 * named. So Clear This Device asks first, and copies nothing to Drive.
 */
import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  type ClearDeviceInput,
  ClearSafetyBackupError,
  SavingClearError,
  useClearDevice,
} from '../hooks/use-clear-device';
import { wrapperFor } from '../testing/query-wrapper';
import { amountsOf } from './helpers/sync-actions';
import { changesWaiting, clearHere } from './helpers/sync-clear';
import { entryIds } from './helpers/sync-data';
import { createWorld, type Device, tick } from './helpers/sync-devices';
import { answerAfterGivingUp, hangSave, muchLater } from './helpers/sync-hang';
import { copiesFor, literal, paid, startAtEpoch } from './helpers/sync-replace-checks';
import { behindBack, noticeKinds, safetyFiles } from './helpers/sync-scenarios';

const world = createWorld();
afterEach(() => {
  world.end();
});

/** $45 (`later`) is on `b` only; then `a` erases all. `b` has not looked at Drive since. */
async function erasedBehind() {
  startAtEpoch(world.drive, 3);
  const a = await world.device({ seed: [paid('old')] });
  const b = await world.device();
  await behindBack(b, async () => {
    await b.save('entry:later', [paid('later')]);
    await b.quiet();
    expect(await a.database.sync.eraseAll()).toEqual({ kind: 'done' });
    await a.quiet();
  });
  expect(noticeKinds(b)).toEqual([]);
  return { a, b };
}

const HELD = { old: 1200, later: 4500 };
const WAITING = { old: 1200, mine: 725 };

const driveNow = () =>
  world.drive.files().map(({ name, text, properties }) => ({ name, text, properties }));

const writesSince = (device: Device, from: number) =>
  device.net.sent.slice(from).filter((one) => ['create', 'update', 'remove'].includes(one.op));

/** Asked first, everything kept; with the person's yes the Device is empty, and Drive untouched. */
async function asksThenClears(b: Device) {
  const drive = driveNow();
  expect(drive.map((file) => file.name)).toEqual(['v1-epoch.json']);
  const from = b.net.sent.length;

  await expect(clearHere(b)).rejects.toThrow(ClearSafetyBackupError);
  expect(await amountsOf(b)).toEqual(HELD);
  expect(driveNow()).toEqual(drive);

  await clearHere(b, { withoutSafetyBackup: true });
  expect(await entryIds(b)).toEqual([]);
  expect(driveNow()).toEqual(drive);
  expect(writesSince(b, from)).toEqual([]);
}

describe('§5.3 rule 12: Clear This Device behind an Erase All Data', () => {
  it('asks first when this Device has noticed the erase', async () => {
    const { b } = await erasedBehind();
    await b.check();
    expect(noticeKinds(b)).toEqual(['erased']);

    await asksThenClears(b);
  });

  it('asks first when this Device has not looked at Drive since', async () => {
    const { b } = await erasedBehind();

    await asksThenClears(b);
  });

  it.each([
    { unread: 'the listing', op: 'list' as const },
    { unread: 'the marker', op: 'download' as const },
  ])('asks first when $unread cannot be read, and copies nothing', async ({ op }) => {
    const { b } = await erasedBehind();
    const drive = driveNow();
    const from = b.net.sent.length;
    b.net.failAt(op);

    await expect(clearHere(b)).rejects.toThrow(ClearSafetyBackupError);

    expect(b.net.failed(), `the ${op} request was made and failed`).toBe(true);
    expect(await amountsOf(b)).toEqual(HELD);
    expect(safetyFiles(world.drive)).toEqual([]);
    expect(driveNow()).toEqual(drive);
    expect(writesSince(b, from)).toEqual([]);
  });

  it('makes its copy and clears again, after Start Again and a new change', async () => {
    const { b } = await erasedBehind();
    await b.check();
    await b.database.sync.startAgain();
    await b.quiet();
    expect(noticeKinds(b)).toEqual([]);
    b.net.setOffline(true);
    await b.save('entry:three', [paid('three')]);
    await b.quiet();
    b.net.setOffline(false);

    await clearHere(b);

    expect(copiesFor(world.drive, 'clear')).toEqual([literal(['later', 'old', 'three'])]);
    expect(await entryIds(b)).toEqual([]);
  });
});

/** Clear is pressed, and a save begins to hang while it waits for Drive's listing. */
async function pressAsSaveHangs(b: Device) {
  const { result } = renderHook(() => useClearDevice(), {
    wrapper: wrapperFor(b.database, b.queryClient),
  });
  const press = (input?: ClearDeviceInput) =>
    result.current.mutateAsync(input).then(
      () => 'cleared',
      (error: unknown) => error,
    );
  const release = b.net.hold('list');
  const from = b.net.sent.length;
  const answer = press();
  const listed = () => b.net.sent.slice(from).some((one) => one.op === 'list');
  for (let turn = 0; turn < 500 && !listed(); turn += 1) await tick(2);
  expect(listed(), 'Clear is asking Drive').toBe(true);
  const hung = await hangSave(b);
  release();
  return { answer, press, hung, from };
}

/** Still saving: nothing is cleared, and the late save is stored once it answers. */
async function keptAll(
  b: Device,
  answer: unknown,
  hung: Awaited<ReturnType<typeof hangSave>> | undefined,
  held: Record<string, number>,
  drive: ReturnType<typeof driveNow>,
) {
  expect(answer).toBeInstanceOf(SavingClearError);
  expect(await amountsOf(b)).toEqual(held);
  expect(driveNow()).toEqual(drive);
  await hung?.answer();
  await muchLater(() => world.settle());
  expect(await amountsOf(b)).toEqual({ ...held, three: 975 });
  expect(safetyFiles(world.drive)).toEqual([]);
}

describe('§10 a save that begins to hang while Clear asks Drive', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('with changes waiting: answers "still saving", clears nothing, also later', async () => {
    const { b } = await changesWaiting(world);
    const drive = driveNow();
    const pressed: Awaited<ReturnType<typeof pressAsSaveHangs>>[] = [];

    const answer = await answerAfterGivingUp(async () => {
      const one = await pressAsSaveHangs(b);
      pressed.push(one);
      return one.answer;
    });

    expect(writesSince(b, pressed[0]?.from ?? 0)).toEqual([]);
    await keptAll(b, answer, pressed[0]?.hung, WAITING, drive);
  });

  // Boss Man, QA 8: behind an erased marker the question may come before "still saving".
  it('after an erase: asks first, then answers "still saving" to the yes', async () => {
    const { b } = await erasedBehind();
    const drive = driveNow();
    const { answer, press, hung, from } = await pressAsSaveHangs(b);
    expect(await answer).toBeInstanceOf(ClearSafetyBackupError);

    const agreed = await answerAfterGivingUp(() => press({ withoutSafetyBackup: true }));

    await keptAll(b, agreed, hung, HELD, drive);
    expect(writesSince(b, from)).toEqual([]);
  });
});
