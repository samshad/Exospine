import type { UserEvent } from '@testing-library/user-event';

/** Presses a button by mouse, Enter and Space, for a test that a press changes nothing. */
export async function pressEveryWay(user: UserEvent, button: HTMLElement): Promise<void> {
  await user.click(button);
  button.focus();
  await user.keyboard('{Enter}');
  await user.keyboard(' ');
}
