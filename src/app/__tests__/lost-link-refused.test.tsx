/** A refused or unchecked write never says a lost part (#700, slice D row 17). */
import { deleteBundleStatements } from '@/db/repositories/recently-deleted-repository';
import { buildDeleteBundle, utcMillis } from '@/domain';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { entryTarget, itemRow, NOW } from './helpers/bin-app';
import { KEPT_LINE, openKeptApp } from './helpers/kept-app';
import {
  deleteEntries,
  GOAL_TO_EUR,
  item,
  linkedSeed,
  links,
  ON_GOAL,
  said,
} from './helpers/lost-link-app';
import { startClock } from './helpers/schedule-app';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

/** The reads after the write: of a Restore, and of an Undo. */
const LEFT_BIN = 'SELECT 1 FROM json_each(?) k CROSS JOIN recently_deleted';
const CAME_BACK = 'CROSS JOIN entries e ON e.id = k.value';
const NO_LINK = [{ id: 'a', goal: null, budget: null }];
const entry = item('a', ON_GOAL);

/** Each way presses its button on an Entry whose Goal is EUR by then. */
const WAYS = [
  {
    way: 'a single Restore',
    unchecked:
      'Could not check whether this was restored. Look in Recently Deleted before you try again.',
    check: LEFT_BIN,
    ready: async () => {
      const app = await openKeptApp('/settings/recently-deleted', [
        ...linkedSeed([entry]),
        GOAL_TO_EUR,
        ...deleteBundleStatements(
          buildDeleteBundle([entryTarget(entry)], utcMillis(NOW - 1000), 'g'),
        ),
      ]);
      const button = within(await itemRow(entry.title)).getByRole('button', {
        name: 'Restore',
      });
      await app.settle();
      return { app, press: () => app.user.click(button) };
    },
  },
  {
    way: 'an Undo',
    unchecked:
      'Could not check whether this was undone. Look in Recently Deleted before you try again.',
    check: CAME_BACK,
    ready: async () => {
      const app = await openKeptApp('/entries', linkedSeed([entry]));
      const button = await deleteEntries(app, ['Lunch a']);
      await app.meanwhile([GOAL_TO_EUR]);
      return { app, press: () => app.user.click(button) };
    },
  },
];

describe.each(WAYS)('$way that would lose a link', ({ ready, unchecked, check }) => {
  it('refused: only the line that waits; saved later, it stays quiet', async () => {
    const { app, press } = await ready();
    app.refuse();
    await press();
    await app.settle();
    expect(await screen.findByText(KEPT_LINE)).toBeVisible();
    expect(said()).toEqual([]);
    await app.mend();
    await app.settle();
    expect(app.unsaved()).toBe(0);
    expect(await links(app)).toEqual(NO_LINK);
    expect(said()).toEqual([]);
  });

  it.each(['at once', 'after it was kept'])(
    'whose check fails %s says so, without a lost part',
    async (when) => {
      const { app, press } = await ready();
      if (when !== 'at once') app.refuse();
      app.failNext(3, check);
      await press();
      if (when !== 'at once') {
        await app.settle();
        expect(said()).toEqual([]);
        await app.mend();
      }
      expect(await screen.findByText(unchecked, {}, { timeout: 4000 })).toBeVisible();
      await app.settle();
      expect(said()).toEqual([unchecked]);
      expect(await links(app)).toEqual(NO_LINK);
    },
  );
});
