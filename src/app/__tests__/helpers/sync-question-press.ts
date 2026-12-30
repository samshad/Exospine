/**
 * "Answer" in the banner, pressed right after the Reports link (plan §11 B8). A page is drawn late
 * only the first time in a test file, so each start page needs a file of its own.
 */
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect } from 'vitest';

import type { World } from '../../../db/__tests__/helpers/sync-devices';
import { wrongAccount } from './sync-notice-states';
import { must, noticeLine, openApp, pageDrawn, SLOW } from './sync-screen';

const WRONG_ASKS = 'This device syncs with person@example.com.';

export const answerOf = async () =>
  within(noticeLine(await screen.findByText(WRONG_ASKS, {}, SLOW))).getByRole('button', {
    name: 'Answer',
  });

/** The app of a Device with a question waiting, drawn at `path`. */
export async function startAsked(world: World, path: string) {
  const { b } = await wrongAccount(world);
  const app = await openApp(b, path);
  const user = userEvent.setup();
  await answerOf();
  await pageDrawn();
  return { app, user };
}

const reportsHeading = () =>
  screen.queryByRole('heading', { level: 1, name: 'Reports', hidden: true });

/** One press of "Answer" while Reports is still on its way opens the box. */
export async function pressedOnItsWay(world: World, from: string) {
  const { user } = await startAsked(world, from);

  await act(() => new Promise<void>((done) => setTimeout(done, 1000)));
  await user.click(must(screen.getAllByRole('link', { name: 'Reports' })[0]));
  const answer = await answerOf();
  // The page really is still on its way at the press.
  expect(reportsHeading()).not.toBeInTheDocument();
  // A direct press: `user.click` takes a moment, in which the page can be drawn after all.
  const atClick: (HTMLElement | null)[] = [];
  answer.addEventListener('click', () => atClick.push(reportsHeading()), { capture: true });
  act(() => {
    answer.click();
  });
  expect(atClick).toEqual([null]);

  await screen.findByRole('heading', { level: 1, name: 'Reports', hidden: true }, SLOW);
  await act(() => new Promise<void>((done) => setTimeout(done, 500)));
  expect(await screen.findByRole('dialog')).toBeInTheDocument();
}
