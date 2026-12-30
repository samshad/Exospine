/**
 * Plan §11 (QB2): "Back closes a box and never answers it. Reload shows the same notice again."
 * Close and Esc close as in today's boxes, and focus returns to the button that opened the box.
 */
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createWorld } from '../../db/__tests__/helpers/sync-devices';
import { numberedItems } from '../../db/__tests__/helpers/sync-scenarios';
import { type Box, BOXES, boxClosed, openBox, type OpenBox } from './helpers/sync-boxes';
import { money, reasons } from './helpers/sync-outcomes';
import { DATA, must, noticeLine, pageDrawn, SLOW } from './helpers/sync-screen';

vi.mock('@/shared/lib/sign-in-offered', () => ({ SIGN_IN_OFFERED: true }));

const world = createWorld();
afterEach(() => {
  cleanup();
  world.end();
});

/** What each Device holds while the question of its box is open: nothing is answered. */
const HELD: Record<string, { b: object; a?: object }> = {
  'join-choice': { b: { tea: 1200 }, a: { rent: 1100 } },
  brake: { b: numberedItems(22), a: { e022: 1022 } },
  'wrong-account': { b: { rent: 1200 } },
  erased: { b: { rent: 1200 }, a: {} },
  removed: { b: { rent: 1200 }, a: { rent: 1200 } },
};

const driveNow = () =>
  Object.fromEntries(world.drive.files().map((file) => [file.name, file.text]));

/** After Sync has had time to run on both: data, Drive and the question are as they were. */
async function unanswered({ a, b, app }: OpenBox, box: Box, drive: Record<string, string>) {
  await act(() => b.check());
  await act(async () => a?.check());

  expect(app.calls).toEqual([]);
  expect(await money(b)).toEqual(HELD[box.notice]?.b);
  if (a) expect(await money(a)).toEqual(HELD[box.notice]?.a);
  expect(driveNow()).toEqual(drive);
  expect(reasons(world.drive)).toEqual([]);
  expect(b.login.count('leave')).toBe(0);
  expect(b.status().notices.map((one) => one.kind)).toContain(box.notice);
  expect(screen.getByText(box.asks)).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
}

const CLOSERS = [
  {
    how: '"Close"',
    close: async ({ user, dialog }: OpenBox) => {
      await user.click(must(within(dialog).getAllByRole('button', { name: 'Close' })[0]));
    },
  },
  {
    how: 'Escape',
    close: ({ user }: OpenBox) => user.keyboard('{Escape}'),
  },
  {
    how: 'Back',
    close: async ({ app }: OpenBox) => {
      await act(async () => app.router.navigate(-1));
    },
  },
];

const CASES = BOXES.flatMap((box) => CLOSERS.map((closer) => ({ ...box, ...closer, box })));

describe('§11 a closed box has answered nothing', () => {
  it.each(CASES)('$notice, $how: still asked, and focus is on "Answer"', async (entry) => {
    const held = await openBox(world, entry.box, DATA, { from: '/overview' });
    await act(async () => held.a?.check());
    const drive = driveNow();

    await entry.close(held);
    await boxClosed();

    // Back may also leave the page; then there is no button to focus.
    if (held.app.router.state.location.pathname !== DATA) {
      expect(entry.how).toBe('Back');
      await act(async () => held.app.router.navigate(DATA));
      await screen.findByText(entry.box.asks, {}, SLOW);
      await unanswered(held, entry.box, drive);
      return;
    }
    const line = noticeLine(screen.getByText(entry.box.asks));
    await waitFor(() => {
      expect(within(line).getByRole('button', { name: 'Answer' })).toHaveFocus();
    }, SLOW);
    await unanswered(held, entry.box, drive);
  });

  it.each(BOXES)('$notice, Back with the box opened from the banner', async (box) => {
    const held = await openBox(world, box, '/', { from: '/entries' });
    await act(async () => held.a?.check());
    const drive = driveNow();

    await act(async () => held.app.router.navigate(-1));
    await boxClosed();

    await screen.findByText(box.asks, {}, SLOW);
    await unanswered(held, box, drive);
  });

  it.each(BOXES)('$notice, Reload with the box open: the notice and no box', async (box) => {
    const held = await openBox(world, box);
    await act(async () => held.a?.check());
    const drive = driveNow();
    const { pathname, search } = held.app.router.state.location;
    const state = held.app.router.state.location.state as unknown;

    await act(() => held.app.reload());
    // A browser keeps the history entry's state over a Reload; the memory router does not.
    await act(async () =>
      held.app.router.navigate(`${pathname}${search}`, { replace: true, state }),
    );

    await screen.findByText(box.asks, {}, SLOW);
    await pageDrawn();
    await unanswered(held, box, drive);
  });
});
