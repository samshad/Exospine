/** After the lost-link message: Reload and Back bring nothing new and no message back (#700). */
import { act, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { entryTarget, lunch } from './helpers/bin-app';
import { toasts } from './helpers/close-kept';
import {
  budgetTarget,
  BUDGET,
  GOAL,
  liveGoal,
  onClosed,
  openLostLinkBin,
  says,
} from './helpers/lost-link-bin';
import { startClock } from './helpers/schedule-app';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const ROW = 'Lunch e1';

type Bin = Awaited<ReturnType<typeof openLostLinkBin>>;

const l356 = async () => {
  const app = await openLostLinkBin([
    entryTarget(onClosed({ manualBudgetId: BUDGET })),
    budgetTarget,
  ]);
  await app.restore(ROW);
  await app.pickChequing();
  await says(ROW, 'Entry restored. Its link to the budget was removed.');
  return app;
};
const l632 = async () => {
  const app = await openLostLinkBin(
    [entryTarget(lunch('e1', { goalId: GOAL }))],
    [liveGoal('EUR')],
  );
  await app.restore(ROW);
  await says(ROW, 'Entry restored. Its link to the goal was removed.');
  return app;
};

async function toSettings(app: Bin) {
  await act(() => app.router.navigate(-1));
  expect(await screen.findByRole('heading', { name: 'Settings' })).toBeVisible();
  expect(screen.queryByRole('heading', { name: 'Recently Deleted' })).toBeNull();
}

describe.each<[string, () => Promise<Bin>, string, string[]]>([
  ['L356', l356, 'chq', ['Eating out']],
  ['L632', l632, 'default', []],
])('after the %s message', (_, run, accountId, left) => {
  it('Reload: the Entry is in Entries without the link, and no message returns', async () => {
    const app = await run();
    const again = await app.reload();
    expect(await screen.findByRole('heading', { name: 'Recently Deleted' })).toBeVisible();
    for (const title of left) expect(await screen.findByText(title)).toBeVisible();
    if (left.length === 0) {
      expect(await screen.findByText('Nothing was deleted lately.')).toBeVisible();
    }
    expect(screen.queryByRole('listitem', { name: ROW })).toBeNull();
    expect(toasts()).toEqual([]);

    await act(() => again.router.navigate('/entries'));
    expect(await screen.findByText(ROW)).toBeVisible();
    expect(toasts()).toEqual([]);
    expect(await app.links()).toEqual([{ a: accountId, b: null, g: null }]);
    expect(await app.binned()).toEqual(left);
  });

  it('Back goes to the page before; nothing new is shown or stored', async () => {
    const app = await run();
    const shown = toasts();
    const stored = [await app.links(), await app.binned()];
    await toSettings(app);
    expect(toasts()).toEqual(shown);
    expect([await app.links(), await app.binned()]).toEqual(stored);
  });
});

describe('an untouched Recently Deleted page', () => {
  it('Back goes to the page before; nothing is shown or stored', async () => {
    const app = await openLostLinkBin(
      [entryTarget(lunch('e1', { goalId: GOAL }))],
      [liveGoal('EUR')],
    );
    expect(await screen.findByRole('listitem', { name: ROW })).toBeVisible();
    await toSettings(app);
    expect(toasts()).toEqual([]);
    expect(await app.links()).toEqual([]);
    expect(await app.binned()).toEqual([ROW]);
  });
});
