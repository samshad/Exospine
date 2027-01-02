/** A press on a page whose reads worked until then and fail from now on (#988). */
import type { Statement } from '@/db';
import { failReads } from '@/db/testing';
import { act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { keptStart } from './kept-start';
import { renderApp } from './render-app';

export async function pressWhenReadsFail(
  path: string,
  seed: readonly Statement[],
  findButton: () => Promise<HTMLElement>,
) {
  const kept = keptStart([...seed]);
  const started = await kept.start();
  if (started.kind !== 'ready') throw new Error('not ready');
  renderApp({ path, start: kept.start });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const button = await findButton();
  await act(() => vi.advanceTimersByTimeAsync(1_000)); // the page has finished reading
  failReads(started.database.client, '', Number.POSITIVE_INFINITY);
  await user.click(button);
}
