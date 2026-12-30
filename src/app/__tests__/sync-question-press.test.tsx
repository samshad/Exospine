/**
 * Plan §11 B8 (QB2): "A box opens only when the person presses the notice's button" - so one press
 * of "Answer" on the screen opens it, wherever the person has been before, in one running app.
 */
import { act, cleanup, screen } from '@testing-library/react';
import type userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createWorld } from '../../db/__tests__/helpers/sync-devices';
import { boxClosed } from './helpers/sync-boxes';
import { answerOf, pressedOnItsWay, startAsked } from './helpers/sync-question-press';
import { must, pageDrawn, SLOW, type SyncApp } from './helpers/sync-screen';

vi.mock('@/shared/lib/sign-in-offered', () => ({ SIGN_IN_OFFERED: true }));

const world = createWorld();
afterEach(() => {
  cleanup();
  world.end();
});

const start = (path: string) => startAsked(world, path);

/** One press, and the box is there. */
async function onePress(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await answerOf());
  expect(await screen.findByRole('dialog', {}, SLOW)).toBeInTheDocument();
}

const goTo = async (app: SyncApp, to: string | number) => {
  await act(() => (typeof to === 'number' ? app.router.navigate(to) : app.router.navigate(to)));
  await pageDrawn();
};

const CLOSERS = [
  {
    how: 'Escape',
    close: (user: ReturnType<typeof userEvent.setup>) => user.keyboard('{Escape}'),
  },
  {
    how: '"Close"',
    close: (user: ReturnType<typeof userEvent.setup>) =>
      user.click(must(screen.getAllByRole('button', { name: 'Close' })[0])),
  },
];

describe('§11 B8 one press of "Answer" opens the box', () => {
  it.each(CLOSERS)('again at once after $how', async ({ close }) => {
    const { user } = await start('/');
    await onePress(user);

    await close(user);
    await boxClosed();

    await onePress(user);
  });

  it('after going to another page, and after Back', async () => {
    const { app, user } = await start('/');

    await goTo(app, '/entries');
    await onePress(user);
    await user.keyboard('{Escape}');
    await boxClosed();
    await goTo(app, -1);

    expect(app.router.state.location.pathname).toBe('/overview');
    await onePress(user);
  });

  it('when a second notice comes, before the press or with the box open', async () => {
    const { app, user } = await start('/');
    const second = { kind: 'currency-clash', code: 'XYZ', devices: ['Phone', 'Laptop'] } as const;

    act(() => {
      app.arrive(second);
    });
    await onePress(user);
    act(() => {
      app.arrive({ kind: 'join-choice' });
    });
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    await user.keyboard('{Escape}');
    await boxClosed();

    await onePress(user);
  });

  // A page shown for the first time takes a moment to draw, the old screen and its banner stay up
  // meanwhile. Keep this case the only one of the file that goes to Reports: a page is drawn late
  // only the first time.
  it('pressed right after the Reports link, while that page is on its way', async () => {
    await pressedOnItsWay(world, '/');
  });
});
