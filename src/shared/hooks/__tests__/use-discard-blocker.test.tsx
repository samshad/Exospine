/** Which leaves a page holds, in a real router (#706). */
import { openQuestion } from '@/shared/lib/open-question';
import { act, render } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { expect, it, vi } from 'vitest';

import { useDiscardBlocker, useHeldHistory } from '../use-discard-blocker';

/** `Page` at `/page`, with `/before` behind it and `/after` ahead of it. */
function open(Page: () => null) {
  const router = createMemoryRouter(
    [
      { path: '/page', Component: Page },
      { path: '*', element: null },
    ],
    { initialEntries: ['/before', '/page', '/after'], initialIndex: 1 },
  );
  render(<RouterProvider router={router} />);
  const go = async (to: number | string, replace = false) => {
    await act(async () => {
      await (typeof to === 'number' ? router.navigate(to) : router.navigate(to, { replace }));
      // The router does not wait for a step in the history.
      await new Promise((done) => setTimeout(done, 0));
    });
    return router.state.location.pathname;
  };
  const leaves = () => [...router.state.blockers.values()].map(({ state }) => state);
  return { go, leaves };
}

it('does not ask the page about a Back that only answers an open question', async () => {
  const shouldBlock = vi.fn(() => false);
  const { go } = open(() => {
    useDiscardBlocker(shouldBlock);
    return null;
  });
  const goBack = vi.fn();
  const answered = openQuestion(goBack);
  expect(await go(-1)).toBe('/page');
  expect(goBack).toHaveBeenCalledTimes(1);
  expect(shouldBlock).not.toHaveBeenCalled();

  answered();
  expect(await go(-1)).toBe('/before');
  expect(shouldBlock).toHaveBeenCalledTimes(1);
});

it('holds Back and Forward while busy, never makes them later, and then lets them go', async () => {
  let busy = true;
  const { go, leaves } = open(() => {
    useHeldHistory(() => busy);
    return null;
  });
  expect(await go(-1)).toBe('/page');
  // Given back at once: the router keeps no leave that could still be made.
  expect(leaves()).toEqual(['unblocked']);
  expect(await go(1)).toBe('/page');
  expect(await go(-1)).toBe('/page');
  busy = false;
  expect(await go('/page', true)).toBe('/page');
  expect(await go(1)).toBe('/after');
});

it('lets a redirect of the app go while busy', async () => {
  const { go } = open(() => {
    useHeldHistory(() => true);
    return null;
  });
  expect(await go('/start', true)).toBe('/start');
});
