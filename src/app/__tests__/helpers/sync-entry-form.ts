/** The New entry and Edit entry forms, as a person finds them. */
import { screen, within } from '@testing-library/react';
import type userEvent from '@testing-library/user-event';

import { SLOW } from './sync-screen';

export async function editor(name: 'New entry' | 'Edit entry') {
  const dialog = await screen.findByRole('dialog', { name }, SLOW);
  const amount = await within(dialog).findByLabelText('Amount', {}, SLOW);
  const title = within(dialog).getByLabelText('Title (optional)');
  const button = (named: string) => within(dialog).getByRole('button', { name: named });
  return { dialog, amount, title, button };
}

/** Today's rules: a changed form asks before it is left. */
export async function discard(
  user: ReturnType<typeof userEvent.setup>,
  answer: 'Discard' | 'Keep Editing' = 'Discard',
) {
  const prompt = await screen.findByRole('dialog', { name: 'Discard changes?' }, SLOW);
  await user.click(within(prompt).getByRole('button', { name: answer }));
}

export const shownValue = (field: HTMLElement) => (field as HTMLInputElement).value;
