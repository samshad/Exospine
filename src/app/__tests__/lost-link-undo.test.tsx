/** Undo of deleted Entries says which links it could not keep (#700, slice D row 15). */
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { openKeptApp } from './helpers/kept-app';
import { keptStart } from './helpers/kept-start';
import {
  deleteBudget,
  deleteEntries,
  GOAL_TO_EUR,
  item,
  linkedSeed,
  links,
  ON_BUDGET,
  ON_GOAL,
  said,
} from './helpers/lost-link-app';
import { ONBOARDED, renderApp } from './helpers/render-app';
import { startClock } from './helpers/schedule-app';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const BUDGET_GONE = '1 entry restored. Its link to the budget was removed.';

describe('Undo with a lost link', () => {
  it('the Budget was deleted while the Undo of the Entry still showed', async () => {
    const app = await openKeptApp('/entries', linkedSeed([item('a', ON_BUDGET)]));
    const undo = await deleteEntries(app, ['Lunch a']);
    await deleteBudget(app);
    await app.user.click(undo);
    expect(await screen.findByText(BUDGET_GONE)).toBeVisible();
    await app.settle();
    expect(said()).toEqual([BUDGET_GONE]);
    expect(await links(app)).toEqual([{ id: 'a', goal: null, budget: null }]);
  });

  it('three Entries, two on a Goal that no longer fits', async () => {
    const app = await openKeptApp(
      '/entries',
      linkedSeed([item('a', ON_GOAL), item('b', ON_GOAL), item('c')]),
    );
    const undo = await deleteEntries(app, ['Lunch a', 'Lunch b', 'Lunch c']);
    await app.meanwhile([GOAL_TO_EUR]);
    await app.user.click(undo);
    const text = '3 entries restored. The link to a goal was removed from 2 entries.';
    expect(await screen.findByText(text)).toBeVisible();
    await app.settle();
    expect(said()).toEqual([text]);
    expect(await links(app)).toEqual(
      ['a', 'b', 'c'].map((id) => ({ id, goal: null, budget: null })),
    );
  });

  it('a plain Undo, with links that stay, says nothing', async () => {
    const app = await openKeptApp(
      '/entries',
      linkedSeed([item('a', ON_BUDGET), item('b', ON_GOAL)]),
    );
    await app.user.click(await deleteEntries(app, ['Lunch a', 'Lunch b']));
    // Finished first: the rows are back on screen.
    expect(await screen.findByRole('checkbox', { name: 'Select Lunch a' })).toBeVisible();
    await app.settle();
    expect(await links(app)).toEqual([
      { id: 'a', goal: null, budget: 'food' },
      { id: 'b', goal: 'g1', budget: null },
    ]);
    expect(said()).toEqual([]);
  });
});

describe('after the Undo message', () => {
  /** The whole app over one database that a second render reloads. */
  async function undone() {
    const store = keptStart([...ONBOARDED, ...linkedSeed([item('a', ON_BUDGET)])]);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const settle = () => act(() => new Promise<void>((done) => setTimeout(done, 150)));
    const view = renderApp({ path: '/entries', start: store.start });
    const go = (to: string | -1) =>
      act(async () => {
        await (to === -1 ? view.router.navigate(-1) : view.router.navigate(to));
      });
    const app = { user, settle, go, query: store.query };
    const undo = await deleteEntries(app, ['Lunch a']);
    await deleteBudget(app);
    await user.click(undo);
    expect(await screen.findByText(BUDGET_GONE)).toBeVisible();
    await settle();
    return { ...app, view, store };
  }

  it('Back brings nothing new', async () => {
    const app = await undone();
    await app.go(-1);
    await app.settle();
    expect(await screen.findByRole('checkbox', { name: 'Select Lunch a' })).toBeVisible();
    expect(said().filter((text) => text !== BUDGET_GONE)).toEqual([]);
    expect(screen.queryAllByText(BUDGET_GONE).length).toBeLessThanOrEqual(1);
  });

  it('a Reload brings no message back, and the Entry has no link', async () => {
    const app = await undone();
    // A real reload also empties sonner, which keeps its toasts in memory outside the React tree.
    await act(async () => {
      toast.dismiss();
      await new Promise<void>((done) => setTimeout(done, 300));
    });
    app.view.unmount();
    renderApp({ path: '/entries', start: app.store.start });
    expect(await screen.findByRole('checkbox', { name: 'Select Lunch a' })).toBeVisible();
    await app.settle();
    expect(said()).toEqual([]);
    expect(await links(app)).toEqual([{ id: 'a', goal: null, budget: null }]);
    expect(await app.store.query('SELECT item_type AS type FROM recently_deleted')).toEqual([
      { type: 'budget' },
    ]);
  });
});
