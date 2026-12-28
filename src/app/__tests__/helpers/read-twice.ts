import type { Statement } from '@/db';
import { cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect } from 'vitest';

import { keptStart } from './kept-start';
import { renderApp } from './render-app';

type User = ReturnType<typeof userEvent.setup>;

/** Renders `path`, reads with `read`, then again after a reload of the same database. */
export function twiceOn(
  defaultSeed: readonly Statement[],
  options?: Parameters<typeof userEvent.setup>[0],
) {
  return async (
    path: string,
    read: (user: User) => Promise<unknown>,
    expected: unknown,
    seed: readonly Statement[] = defaultSeed,
  ) => {
    const app = keptStart(seed);
    for (const load of ['first load', 'reload']) {
      renderApp({ path, start: app.start });
      expect(await read(userEvent.setup(options)), load).toEqual(expected);
      cleanup();
    }
  };
}
