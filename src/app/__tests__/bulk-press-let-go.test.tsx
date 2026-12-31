/** What a person does while a pressed bar button still waits for the ticked rows. */
import { screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { expectToast, toasts } from './helpers/bulk-undo';
import { SEARCH } from './helpers/entries-search';
import { action, changed, pressDuringRead } from './helpers/held-bar';
import { startClock } from './helpers/schedule-app';
import { tickedRowsRead } from './helpers/ticked-read';

beforeEach(() => {
  startClock();
  window.sessionStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
});

type App = Awaited<ReturnType<typeof pressDuringRead>>;

const lettingGo: readonly { what: string; does: (app: App) => Promise<void> }[] = [
  { what: 'Clear', does: (app) => app.press('Clear') },
  { what: 'Escape', does: (app) => app.user.keyboard('{Escape}') },
  { what: 'leaving the page', does: (app) => app.go('/settings') },
  {
    what: 'clearing and ticking the same again',
    does: async (app) => {
      await app.press('Clear');
      await app.tick('Rent', 'Gym');
    },
  },
];

async function answered(app: App, name: 'Delete' | 'Category') {
  app.release();
  await app.settle();
  if (screen.queryByRole('dialog') !== null) {
    await action(name).box?.(app);
    await app.settle();
  }
}

describe.each(['Delete', 'Category'] as const)('%s pressed during the read, then', (name) => {
  it.each(lettingGo)('$what: the press is let go and nothing is stored', async ({ does }) => {
    const app = await pressDuringRead(name);
    await does(app);
    app.release();
    await app.settle();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(toasts()).toEqual([]);
    expect(await app.seen()).toEqual([]);
  });

  it('one tick less: nothing, or exactly what was ticked at the press', async () => {
    const app = await pressDuringRead(name);
    await app.tick('Gym');
    await answered(app, name);
    const event = name === 'Delete' ? 'DELETE' : 'UPDATE';
    expect([[], changed(event, 'a', 'b')]).toContainEqual(await app.seen());
  });

  it.each([
    {
      what: 'typed search words',
      change: async (app: App) => {
        await app.user.type(screen.getByLabelText(SEARCH), 'cin');
        expect(screen.getByLabelText(SEARCH)).toHaveValue('cin');
      },
    },
    { what: 'a filter in the address', change: (app: App) => app.go('/entries?side=income') },
  ])('$what: nothing, or once on exactly what was ticked at the press', async ({ change }) => {
    const read = tickedRowsRead();
    const app = await pressDuringRead(name, [], read.match);
    await change(app);
    await waitFor(() => {
      expect(screen.queryByRole('checkbox', { name: 'Select Rent' })).toBeNull();
    });
    expect(read.asked).not.toEqual([]);
    await answered(app, name);
    const event = name === 'Delete' ? 'DELETE' : 'UPDATE';
    expect([[], changed(event, 'a', 'b')]).toContainEqual(await app.seen());
  });
});

describe('another bar button pressed during the read', () => {
  it('after Delete, Category does nothing: Delete alone runs', async () => {
    const app = await pressDuringRead('Delete');
    await app.press('Category');
    app.release();
    await app.settle();
    await expectToast(action('Delete').done);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await app.seen()).toEqual(changed('DELETE', 'a', 'b'));
  });

  it('after Category, Delete deletes nothing: the Category box opens', async () => {
    const app = await pressDuringRead('Category');
    await app.press('Delete');
    app.release();
    await screen.findByRole('dialog');
    await answered(app, 'Category');
    await expectToast(action('Category').done);
    expect(await app.seen()).toEqual(changed('UPDATE', 'a', 'b'));
  });
});
