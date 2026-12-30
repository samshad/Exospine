/**
 * A save that hangs, and the 10 s an action gives it (plan §10, "Save waiting in the Save
 * Tracker"; Boss Man, 2026-12-30, "Restore while a save hangs"). An action may wait twice.
 */
import { act, screen, within } from '@testing-library/react';
import { expect, vi } from 'vitest';

import { setDevicePreferenceStatement } from '../../../db/repositories/device-preferences-repository';

import { type Device, tick } from '../../../db/__tests__/helpers/sync-devices';

export const STILL_SAVING = 'Exospine is still saving. Try again in a moment.';

/** One save that gets no answer; the function lets it answer, and checks that it was stored. */
export async function hangSave(b: Device) {
  let answer: () => void = () => undefined;
  const held = new Promise<void>((done) => {
    answer = done;
  });
  b.disk.meanwhile(/device_preferences/, () => held);
  const save = b.save('preference:held', [setDevicePreferenceStatement('syncDeviceName', 'x')]);
  await tick();
  expect(b.disk.happened()).toBe(false);
  return async () => {
    answer();
    expect((await save).saved).toBe(true);
  };
}

/** Fake timers from here on; they also run by themselves, so that screen waits still end. */
export const fakeTime = () => vi.useFakeTimers({ shouldAdvanceTime: true });

const passSeconds = async (seconds: number) => {
  for (let passed = 0; passed < seconds; passed += 1) {
    await act(() => vi.advanceTimersByTimeAsync(1_000));
    await act(() => tick());
  }
};

export const isOff = (button: HTMLElement) =>
  (button as HTMLButtonElement).disabled || button.getAttribute('aria-disabled') === 'true';

/** The box says it; Clear This Device says it in a toast, as it says all its failures (#688). */
export type Where = 'box' | 'toast';

/**
 * Right after the press: `button` is off, nothing is said for 8 s, and by 20 s the screen says
 * exactly that Exospine is still saving, with the box open and `button` usable again.
 */
export async function givesUp(dialog: HTMLElement, button: HTMLElement, where: Where = 'box') {
  expect(isOff(button)).toBe(true);
  await passSeconds(8);
  expect(screen.queryByText(STILL_SAVING, { exact: false })).not.toBeInTheDocument();
  expect(isOff(button)).toBe(true);
  for (let second = 8; second < 20; second += 1) {
    if (screen.queryByText(STILL_SAVING, { exact: false })) break;
    await passSeconds(1);
  }
  if (where === 'box') saysStillSaving(dialog);
  else expect(screen.getByText(STILL_SAVING)).toBeInTheDocument();
  expect(dialog).toBeInTheDocument();
  expect(isOff(button)).toBe(false);
}

function saysStillSaving(dialog: HTMLElement) {
  expect(within(dialog).getByRole('alert').textContent).toBe(STILL_SAVING);
}

/** The save answers and more time passes: the box stays as it was. Real time again afterwards. */
export async function answersLate(
  answer: () => Promise<void>,
  dialog: HTMLElement,
  button: HTMLElement,
  where: Where = 'box',
) {
  await act(answer);
  await passSeconds(30);
  vi.useRealTimers();
  // A toast has gone by itself by now; the box keeps its line.
  if (where === 'box') saysStillSaving(dialog);
  expect(dialog).toBeInTheDocument();
  expect(button).toBeInTheDocument();
  expect(isOff(button)).toBe(false);
}
