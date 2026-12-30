/** A save that gets no answer until the test lets it, and fake time beside real database work. */
import { expect, vi } from 'vitest';

import { paid } from './sync-replace-checks';
import { type Device, tick } from './sync-devices';

/** The late save of every case: `three`, $9.75, which no set-up holds. */
export async function hangSave(device: Device) {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((done) => {
    release = done;
  });
  const reached: true[] = [];
  device.disk.meanwhile(/INSERT INTO entries/, () => {
    reached.push(true);
    return gate;
  });
  const saved = device.save('entry:three', [paid('three')]);
  for (let turn = 0; turn < 500 && reached.length === 0; turn += 1) await tick(2);
  expect(reached, 'the save is at its write').toHaveLength(1);
  return {
    async answer() {
      release();
      expect(await saved).toEqual({ saved: true });
    },
  };
}

/** Lets `ms` of fake time pass in steps, with real time between them for work that needs it. */
export async function pass(ms: number, step = 300) {
  for (let gone = 0; gone < ms; gone += step) {
    await vi.advanceTimersByTimeAsync(Math.min(step, ms - gone));
    await tick(3);
  }
}

/**
 * One press beside a hanging save: no answer just under 10 s, and one by 20 s, as an action may
 * wait twice (plan §10 "Save waiting in the Save Tracker"; Boss Man, decisions of QA Lead 4).
 */
export async function answerAfterGivingUp<Answer>(press: () => Promise<Answer>) {
  const got: Answer[] = [];
  const pressed = press().then((answer) => {
    got.push(answer);
  });
  await tick(100);
  await pass(9_900);
  expect(got, 'answered before 10 s were over').toEqual([]);
  await pass(10_100);
  await tick(100);
  expect(got, 'no answer after 20 s').toHaveLength(1);
  await pressed;
  return got[0] as Answer;
}

/** Much more time, with Sync's own runs and every Device looking at Drive. */
export async function muchLater(settle: () => Promise<void>) {
  for (let round = 0; round < 3; round += 1) {
    await pass(60_000, 5_000);
    await settle();
  }
}
