/**
 * Plan §10, "Save waiting in the Save Tracker", and Boss Man, 2026-12-30: "Combine", "Replace with
 * my Drive data" and "Start Again" give up after 10 s behind a save that hangs, and nothing of them
 * runs later, also when the save answers after all.
 */
import { cleanup } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { holdings } from '../../db/__tests__/helpers/sync-data';
import { createWorld } from '../../db/__tests__/helpers/sync-devices';
import { boxOf, ERASED, JOIN, openBox, REMOVED } from './helpers/sync-boxes';
import * as danger from './helpers/sync-danger';
import * as hang from './helpers/sync-hang';
import { type Answer, answered, ANSWERS, reasons, stillAsked } from './helpers/sync-outcomes';
import { must } from './helpers/sync-screen';

vi.mock('@/shared/lib/sign-in-offered', () => ({ SIGN_IN_OFFERED: true }));

const world = createWorld();
afterEach(() => {
  vi.useRealTimers();
  cleanup();
  world.end();
});

const answerOf = (box: Answer['box'], name: string) =>
  must(ANSWERS.find((one) => one.box === box && one.name === name));

const CASES = [
  answerOf(JOIN, 'Combine'),
  answerOf(JOIN, 'Replace with my Drive data'),
  answerOf(ERASED, 'Start Again'),
  answerOf(REMOVED, 'Start Again'),
].map((entry) => ({ ...entry, notice: entry.box.notice }));

describe('§10 a save hangs: an answer gives up after 10 s', () => {
  it.each(CASES)('$notice "$name"; a second press works', async (entry) => {
    const held = await openBox(world, entry.box);
    const { b, button, dialog, user } = held;
    const before = await holdings(b);
    const files = danger.driveNow(world);
    const copies = reasons(world.drive);
    const answer = await hang.hangSave(b);
    const pressed = button(entry.name);
    hang.fakeTime();

    await user.click(pressed);
    await hang.givesUp(dialog, pressed);
    await hang.answersLate(answer, dialog, pressed);

    expect(boxOf(entry.box)).toBe(dialog);
    await stillAsked(held, entry.notice, before);
    expect(danger.driveNow(world)).toEqual(files);
    expect(b.status().job).toBeNull();

    await user.click(button(entry.name));

    await answered(held, entry, world.drive, copies);
  });
});
