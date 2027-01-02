/** Bulk change of the Category: the dialog waits for the count of the use (#987). */
import { useBookScopeStore } from '../state/book-scope-store';
import type { BookId } from '@/domain';
import { act, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { toasts } from './helpers/bulk-undo';
import { choice, onToday } from './helpers/category-picker';
import { SEARCH } from './helpers/entries-search';
import { action, changed, matching, openBar } from './helpers/held-bar';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
onToday();
afterEach(() => {
  act(() => {
    useBookScopeStore.setState({ scope: { kind: 'all' } });
  });
});

/** The one read that counts the use of the Categories. */
const COUNT = /SUM\(status = 'posted'/;

type App = Awaited<ReturnType<typeof openBar>>;

const noDialog = () => {
  expect(screen.queryByRole('dialog')).toBeNull();
};

const nothingHappened = async (app: App) => {
  noDialog();
  expect(toasts()).toEqual([]);
  expect(await app.seen()).toEqual([]);
};

/** "Category" is pressed on the ticked Rent while the count is held. */
async function pressWhileCounting() {
  const app = await openBar('Category');
  await app.tick('Rent');
  await app.settle();
  const held = app.hold(COUNT);
  await app.press('Category');
  await app.settle();
  return { ...app, ...held };
}

const theDialog = () => screen.findByRole('dialog', { name: /^Change category/ });

describe('"Category" while the use is still being counted', () => {
  it('opens no dialog before the answer, and then one, once (R13)', async () => {
    const app = await pressWhileCounting();
    await nothingHappened(app);
    app.release();
    const dialog = await theDialog();
    await app.settle();
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    // Food is what Rent, Gym and Cinema use, so the answer of the count is in the choices.
    expect(choice(dialog).shown()).toContain('Food');
    await app.user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await app.settle();
    await nothingHappened(app);
  });

  it('opens with the order of the list and no error when the count fails (R13)', async () => {
    const app = await openBar('Category', [
      { sql: "UPDATE categories SET sort_order = 99 WHERE id = 'cat-food'", params: [] },
    ]);
    await app.tick('Rent');
    await app.settle();
    app.control.failReads = COUNT;
    await app.press('Category');
    const dialog = await screen.findByRole(
      'dialog',
      { name: /^Change category/ },
      { timeout: 20_000 },
    );
    // Food is used most and stands last in the list: a count that worked would show it.
    expect(choice(dialog).shown()).toEqual([
      'Groceries',
      'Dining Out',
      'Transport',
      'Housing',
      'Utilities',
      'Health',
      'Shopping',
      'Entertainment',
    ]);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(toasts()).toEqual([]);
    await app.user.click(choice(dialog).button('Housing'));
    await app.user.click(within(dialog).getByRole('button', { name: 'Change' }));
    await app.settle();
    expect(await app.seen()).toEqual(changed('UPDATE', 'a'));
    expect(await app.peek("SELECT category_id FROM entries WHERE id = 'a'")).toEqual([
      { category_id: 'cat-housing' },
    ]);
  });

  const ends: readonly { what: string; does: (app: App) => Promise<void> }[] = [
    { what: 'Clear', does: (app) => app.press('Clear') },
    { what: 'unticking all', does: (app) => app.tick('Rent') },
    {
      what: 'a changed search',
      does: async (app) => {
        await app.user.type(screen.getByLabelText(SEARCH), 'cin');
      },
    },
    // While rows are ticked the bar lies over these controls, so they are found as hidden ones.
    {
      what: 'a changed filter',
      does: (app) => app.user.click(screen.getByRole('radio', { name: 'Income', hidden: true })),
    },
    {
      what: 'a changed Sort',
      does: async (app) => {
        await app.user.click(screen.getByRole('button', { name: /^Sort:/, hidden: true }));
        await app.user.click(await screen.findByRole('menuitemradio', { name: 'Oldest first' }));
      },
    },
    {
      what: 'another Book',
      does: () => {
        act(() => {
          useBookScopeStore.setState({ scope: { kind: 'one', bookId: 'biz' as BookId } });
        });
        return Promise.resolve();
      },
    },
  ];

  it.each(ends)('$what ends the press for good (R13)', async ({ does }) => {
    const app = await pressWhileCounting();
    await does(app);
    await app.settle();
    await app.settle();
    app.release();
    await app.settle();
    await nothingHappened(app);

    // A new press works: on what is ticked now.
    act(() => {
      useBookScopeStore.setState({ scope: { kind: 'all' } });
    });
    await app.go('/entries');
    const field = screen.queryByLabelText(SEARCH);
    if (field !== null) await app.user.clear(field);
    await app.settle();
    await app.tick('Gym');
    await app.settle();
    await app.press('Category');
    await action('Category').box?.(app);
    await app.settle();
    expect(await app.seen()).toEqual(changed('UPDATE', 'b'));
  });

  it('lets Delete, Account and Book do nothing meanwhile (R13)', async () => {
    const app = await pressWhileCounting();
    for (const name of ['Delete', 'Account', 'Book']) {
      await app.press(name);
      await app.settle();
      await nothingHappened(app);
    }
    app.release();
    await theDialog();
    await app.settle();
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(await app.seen()).toEqual([]);
  });

  it.each(['Delete', 'Account', 'Book'] as const)(
    'does not hold up bulk %s when no dialog was asked for (R13)',
    async (name) => {
      const app = await openBar('Category');
      await app.tick('Rent', 'Gym');
      await app.settle();
      app.hold(COUNT);
      await app.press(action(name).button);
      await action(name).box?.(app);
      await app.settle();
      expect(await app.seen()).toEqual(matching(action(name).wrote));
      expect(toasts()).toEqual([expect.stringMatching(action(name).done)]);
    },
  );
});
