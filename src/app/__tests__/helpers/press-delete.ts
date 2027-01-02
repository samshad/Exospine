/** "Delete" of the Entry form, pressed as a person presses it: once the form has loaded. */
import { waitFor, within } from '@testing-library/react';
import type userEvent from '@testing-library/user-event';
import { expect } from 'vitest';

/** The button is off while the form loads, and the loaded form may put a new one in its place. */
export async function pressDelete(user: ReturnType<typeof userEvent.setup>, editor: HTMLElement) {
  const button = () => within(editor).getByRole('button', { name: 'Delete' });
  await waitFor(() => {
    expect(button()).toBeEnabled();
  });
  await user.click(button());
}

/** A refusal over the Loan editor takes a press a moment after it is first on the screen. */
export async function takesPresses(refusal: HTMLElement) {
  await waitFor(() => {
    expect(refusal).toHaveStyle({ pointerEvents: 'auto' });
  });
}
