import { SECOND_PRESS_MS } from '@/shared/lib/second-press';
import { pressAt } from '@/test/press-at';
import { act, screen, waitFor } from '@testing-library/react';
import { expect } from 'vitest';

/** What lies behind the dialog and what a press on it does. */
interface Behind {
  readonly target: () => HTMLElement;
  /** True once a press on the target has done its work. */
  readonly acted: () => boolean;
}

/** A button behind the dialog that opens the dialog named `opens`. */
export const opener = (
  name: string,
  opens: string,
  role: 'button' | 'link' = 'button',
): Behind => ({
  target: () => screen.getByRole(role, { name }),
  acted: () => screen.queryByRole('dialog', { name: opens }) !== null,
});

/**
 * Presses `save`, waits for the dialog to go, then presses what lies behind twice: on the saving
 * spot, which must do nothing, and away from it, which must work.
 */
export async function saveThenPress(
  save: HTMLElement,
  behind: Behind,
  arrived: () => void = () => undefined,
) {
  const savedAt = performance.now();
  pressAt(save, 100, 100);
  await waitFor(
    () => {
      expect(screen.queryByRole('dialog')).toBeNull();
      arrived();
    },
    { interval: 5 },
  );
  const target = behind.target();

  pressAt(target, 100, 100);
  expect(performance.now() - savedAt).toBeLessThan(SECOND_PRESS_MS);
  await settle();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(behind.acted()).toBe(false);

  pressAt(target, 200, 200);
  await settle();
  expect(behind.acted()).toBe(true);
}

/** Presses the button named `behind`, which opens the dialog named `opens`; see {@link saveThenPress}. */
export const saveThenPressBehind = (
  save: HTMLElement,
  behind: string,
  opens: string,
  arrived?: () => void,
) => saveThenPress(save, opener(behind, opens), arrived);

/** A dialog opened for the first time loads lazily, so give it the same moment both times. */
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));
