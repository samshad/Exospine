import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { expectToast, toasts } from './helpers/bulk-undo';
import { action, type ActionName, HELD, pressDuringRead, matching } from './helpers/held-bar';
import { startClock } from './helpers/schedule-app';

beforeEach(() => {
  startClock();
  window.sessionStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
});

/** What a person sees and what is stored before the held read is answered. */
async function expectWaiting(app: Awaited<ReturnType<typeof pressDuringRead>>) {
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(toasts()).toEqual([]);
  expect(await app.seen()).toEqual([]);
}

/** The action ran once, on Rent and Gym only, and the box is gone. */
async function expectDoneOnce(app: Awaited<ReturnType<typeof pressDuringRead>>, name: ActionName) {
  const { done, wrote } = action(name);
  await expectToast(done);
  const seen = await app.seen();
  expect(seen).toEqual(matching(wrote));
  expect(seen.join()).not.toMatch(/:c\b/);
  expect(screen.queryByRole('dialog')).toBeNull();
}

describe('a Selection bar button pressed while the ticked rows are still being read', () => {
  it.each(HELD)('%s waits for the read, then acts once on the ticked Entries', async (name) => {
    const app = await pressDuringRead(name);
    await expectWaiting(app);
    app.release();
    await app.settle();
    const { box } = action(name);
    if (box) {
      // Throws when there are two.
      await screen.findByRole('dialog');
      expect(await app.seen()).toEqual([]);
      await box(app);
      await app.settle();
    } else {
      expect(screen.queryByRole('dialog')).toBeNull();
    }
    await expectDoneOnce(app, name);
  });

  it.each(HELD)('%s pressed twice during the read acts once', async (name) => {
    const app = await pressDuringRead(name);
    await app.press(action(name).button);
    await app.settle();
    await expectWaiting(app);
    app.release();
    await app.settle();
    const { box } = action(name);
    if (box) {
      await box(app);
      await app.settle();
    }
    await expectDoneOnce(app, name);
  });

  it.each(['Category', 'Delete'] as const)(
    '%s does not act on an Entry ticked after the press',
    async (name) => {
      const app = await pressDuringRead(name);
      await app.tick('Cinema');
      app.release();
      await app.settle();
      const { box, done, wrote } = action(name);
      if (box) {
        await box(app);
        await app.settle();
        expect(screen.queryByText(/ selected/)).toBeNull();
      }
      await expectToast(done);
      expect(await app.seen()).toEqual(matching(wrote));
    },
  );
});

describe('the box opened after the read', () => {
  it('is one box for Category even when Account was pressed after it', async () => {
    const app = await pressDuringRead('Category');
    await app.press('Account');
    app.release();
    await app.settle();
    await screen.findByRole('dialog');
    await action('Category').box?.(app);
    await app.settle();
    await expectDoneOnce(app, 'Category');
    expect(
      within(document.body).queryByRole('combobox', { name: 'Account', hidden: false }),
    ).toBeNull();
  });
});
