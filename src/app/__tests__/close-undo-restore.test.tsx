/** Restore one and Restore all beside the kept Undo of an Account close (#700 with #738). */
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { closeAccount, type ClosedApp, keepCloseUndo, stored, toasts } from './helpers/close-kept';
import { startClock } from './helpers/schedule-app';

let opened: { readonly stop: () => void } | undefined;
beforeEach(startClock);
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

const BACK = {
  open: true,
  entries: ['gift chq scheduled Gift', 'rent chq scheduled Rent'],
  bin: [],
};
const BOTH = { stop: ['Rent', 'Gift'] };

async function toBin(app: ClosedApp) {
  await app.go('/settings/recently-deleted');
  await screen.findByRole('listitem', { name: 'Gift' });
}

const press = {
  one: async (app: ClosedApp) => {
    const row = within(await screen.findByRole('listitem', { name: 'Gift' }));
    await app.user.click(row.getByRole('button', { name: 'Restore' }));
  },
  all: (app: ClosedApp) => app.user.click(screen.getByRole('button', { name: 'Restore all' })),
};

describe.each(['one', 'all'] as const)('Restore of %s', (how) => {
  it.each(['refuses', 'works'] as const)(
    'writes and says nothing while the Undo waits and storage %s',
    async (storage) => {
      const app = await keepCloseUndo(BOTH);
      opened = app;
      await toBin(app);
      if (storage === 'works') app.work();
      await press[how](app);
      await app.settle();
      expect(app.unsaved()).toBe(1);
      expect(toasts().join()).not.toMatch(/restored|no longer/i);
      await app.mend();
      expect(app.unsaved()).toBe(0);
      expect(await stored(app)).toEqual(BACK);
      expect(toasts().join()).not.toMatch(/restored|no longer/i);
    },
  );

  it('waits for an Undo whose answer was lost, which is sent again and writes once', async () => {
    const app = await closeAccount(BOTH);
    opened = app;
    await toBin(app);
    app.loseAnswer();
    await app.user.click(app.undo);
    await app.settle();
    expect(app.unsaved()).toBe(1);
    expect(await stored(app)).toEqual(BACK);
    await press[how](app);
    await app.settle();
    expect(toasts().join()).not.toMatch(/restored/i);
    await app.mend();
    expect(app.unsaved()).toBe(0);
    expect(await stored(app)).toEqual(BACK);
  });
});

it('a Restore onto a picked Account that is kept before the Undo is not there twice', async () => {
  const app = await closeAccount();
  opened = app;
  await toBin(app);
  await press.one(app);
  const picker = within(await screen.findByRole('dialog'));
  app.refuse();
  await app.user.click(picker.getByRole('button', { name: 'Restore' }));
  await app.settle();
  await app.user.click(app.undo);
  await app.settle();
  expect(app.unsaved()).toBe(2);
  await app.mend();
  expect(app.unsaved()).toBe(0);
  const { open, entries, bin } = await stored(app);
  expect({ open, bin, rent: entries.at(-1), count: entries.length }).toEqual({
    open: true,
    bin: [],
    rent: 'rent chq scheduled Rent',
    count: 2,
  });
  expect(entries[0]).toBe('gift default scheduled Gift');
});
