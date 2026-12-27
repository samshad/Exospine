/** Delete on the Manage list of Goals while an edit of a Goal still waits to be saved (#700). */
import { heldRows } from '@/components/domain/held-rows';
import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import type { GoalId } from '@/domain';
import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { KEPT_LINE, openKeptApp } from './helpers/kept-app';
import { startClock } from './helpers/schedule-app';

type App = Awaited<ReturnType<typeof openKeptApp>>;
let opened: App | undefined;
beforeEach(startClock);
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

const open = async (archived: boolean) => {
  const app = await openKeptApp('/plan/goals', [
    goalStatement(testGoal({ isArchived: archived })),
    goalStatement(testGoal({ id: 'goal-2' as GoalId, name: 'Car', sortOrder: 1 })),
  ]);
  opened = app;
  await screen.findByRole('link', { name: 'Car' });
  return app;
};
/** The list row of the Goal `name`; the archived list is opened first. */
const row = async (app: App, name: string) => {
  const folded = screen.queryByRole('button', { name: /^Archived/, expanded: false });
  if (folded !== null) await app.user.click(folded);
  const found = (await screen.findByRole('link', { name })).closest('li');
  if (found === null) throw new Error('no row');
  return within(found);
};
/** "Holiday" renamed to "Japan" in its form, saved while storage refuses, and left. */
const waitingRename = async (app: App) => {
  await app.go('/plan/goals/goal-1/edit');
  const dialog = within(await screen.findByRole('dialog', { name: 'Edit goal' }));
  const name = await dialog.findByLabelText('Goal name');
  await app.user.clear(name);
  await app.user.type(name, 'Japan');
  app.refuse();
  await app.user.click(dialog.getByRole('button', { name: 'Save' }));
  await app.settle();
  await app.user.click(dialog.getByRole('button', { name: 'Cancel' }));
  await app.settle();
};
const deleteButton = async (app: App, name: string) =>
  (await row(app, name)).getByRole('button', { name: /^Delete/ });
const bin = async (app: App) => JSON.stringify(await app.query('SELECT * FROM recently_deleted'));
const goals = (app: App) => app.query("SELECT name FROM goals WHERE id = 'goal-1'");
const expectOn = async (button: HTMLElement) => {
  await waitFor(() => {
    expect(button).not.toHaveAttribute('aria-disabled');
  });
  expect(button).toBeEnabled();
};

describe.each([
  ['an active', false],
  ['an archived', true],
])('%s Goal whose edit waits', (_what, archived) => {
  it('has Delete off with the reason under its row, and a press writes nothing', async () => {
    const app = await open(archived);
    await waitingRename(app);

    const button = await deleteButton(app, 'Holiday');
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect((await row(app, 'Holiday')).getByRole('status')).toHaveTextContent(KEPT_LINE);
    await app.user.click(button);
    await app.settle();
    expect(app.unsaved()).toBe(1);
    expect(await bin(app)).toBe('[]');

    // Archive and the order stay on, and the other Goal is not touched.
    const archive = archived ? 'Unarchive' : 'Archive goal';
    expect((await row(app, 'Holiday')).getByRole('button', { name: archive })).toBeEnabled();
    if (!archived) {
      const down = (await row(app, 'Holiday')).getByRole('button', { name: 'Move down' });
      expect(down).toBeEnabled();
      expect((await row(app, 'Car')).queryByText(KEPT_LINE)).toBeNull();
    }
    expect(await deleteButton(app, 'Car')).not.toHaveAttribute('aria-disabled');
  });

  it('has Delete on again once the edit has landed', async () => {
    const app = await open(archived);
    await waitingRename(app);
    const button = await deleteButton(app, 'Holiday');

    await app.mend();
    await expectOn(await deleteButton(app, 'Japan'));
    expect(screen.queryByText(KEPT_LINE)).toBeNull();
    expect(button).not.toHaveAttribute('aria-disabled');

    await app.user.click(await deleteButton(app, 'Japan'));
    await app.settle();
    expect(await goals(app)).toEqual([]);
    expect(await bin(app)).toContain('Japan');
  });

  it('has Delete on again when the edit is refused for good', async () => {
    const app = await open(archived);
    await waitingRename(app);
    await app.meanwhile([
      {
        sql: `INSERT INTO delete_markers (id, table_name, row_id, deleted_at, created_at, updated_at)
          VALUES ('gone', 'accounts', 'no-more', 1, 1, 1)`,
      },
    ]);
    app.changeWithin({
      sql: `INSERT INTO entries (id, account_id, direction, amount, currency, occurred_on,
          created_at, updated_at)
        VALUES ('bad', 'no-more', 'expense', 1, 'CAD', '2026-01-01', 1, 1)`,
    });
    await app.retry();
    const button = await deleteButton(app, 'Holiday');
    await expectOn(button);
    app.work();

    await app.user.click(button);
    await app.settle();
    expect(await goals(app)).toEqual([]);
    expect(await bin(app)).toContain('Holiday');
  });
});

it('asks again at a press that comes before the button is drawn off', async () => {
  const app = await open(false);
  const button = await deleteButton(app, 'Holiday');
  let settle: () => void = () => undefined;
  act(() => {
    void heldRows.hold(
      ['goal-1'],
      new Promise<void>((done) => {
        settle = done;
      }),
    );
    button.click();
  });
  await app.settle();

  expect(await bin(app)).toBe('[]');
  await act(async () => {
    settle();
    await Promise.resolve();
  });
});
