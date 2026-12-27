import { act } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';
import { vi } from 'vitest';

/** Presses beside the top dialog, as the second press of a double press does. Needs fake timers. */
export async function pressBeside(user: UserEvent) {
  // A dialog listens for outside presses from the next tick.
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
  const overlay = [...document.querySelectorAll('[data-slot="dialog-overlay"]')].at(-1);
  if (overlay === undefined) throw new Error('no overlay');
  await user.click(overlay);
}
