/** Ticked Entries that were deleted elsewhere after they were read and before the press. */
import { entrySeed, testEntry, testTransfer } from '@/db/testing';
import type { AccountId, CivilDate, EntryId } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { toasts } from './helpers/bulk-undo';
import { GONE } from './helpers/gone-words';
import { action, type ActionName, changed, matching, NAMES, openBar } from './helpers/held-bar';
import { startClock } from './helpers/schedule-app';

beforeEach(() => {
  startClock();
  window.sessionStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
});

/** Rent and Gym are ticked and read, then these go behind the screen, then the button is pressed. */
async function pressAfterGone(name: ActionName, ...gone: string[]) {
  const app = await openBar(name);
  await app.tick('Rent', 'Gym');
  await app.settle();
  for (const id of gone) await app.peek(`DELETE FROM entries WHERE id = '${id}'`);
  await app.press(action(name).button);
  await app.settle();
  return app;
}

/** The one toast on the screen, whole. An Undo button is part of its text. */
const expectWords = (words: string) =>
  waitFor(() => {
    expect(toasts()).toEqual([words]);
  });

describe('ticked Entries gone before the press', () => {
  it.each(NAMES)('%s: one of two gone, does the other and says so', async (name) => {
    const app = await pressAfterGone(name, 'a');
    const { box, wrote } = action(name);
    if (box) {
      const dialog = await screen.findByRole('dialog');
      if (name !== 'Copy') expect(within(dialog).getByRole('heading')).toHaveTextContent('1 of 2');
      await box(app);
      await app.settle();
    }
    await expectWords(`${GONE[name].one}Undo`);
    const left = matching(wrote.slice(1));
    expect(await app.seen()).toEqual([...changed('DELETE', 'a'), ...left]);
  });

  it.each(NAMES)('%s: all gone, says so and does nothing', async (name) => {
    const app = await pressAfterGone(name, 'a', 'b');
    await expectWords(GONE[name].all);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText(/^2 selected/)).toBeVisible();
    // Only the two deletes made behind the screen, and nothing to bring back.
    expect(await app.seen()).toEqual(changed('DELETE', 'a', 'b'));
    expect(await app.peek('SELECT id FROM recently_deleted')).toEqual([]);
  });

  it('tells a gone Transfer, once, and a gone Entry of a Closed Account as changed', async () => {
    const app = await openBar('Category', [
      ...entrySeed([
        testEntry({
          id: 'd' as EntryId,
          title: 'Old dinner',
          accountId: 'old' as AccountId,
          occurredOn: '2026-12-04' as CivilDate,
        }),
        ...testTransfer('mv', 'default' as AccountId, 'sav' as AccountId, {
          occurredOn: '2026-12-04' as CivilDate,
        }),
      ]),
    ]);
    await app.tick('Rent', 'Old dinner', 'Cash → Savings');
    await app.settle();
    await app.peek("DELETE FROM entries WHERE id = 'd' OR transfer_group IS NOT NULL");
    await app.press('Category');
    await action('Category').box?.(app);
    await app.settle();
    await expectWords('1 changed to Housing. 2 entries changed since skipped.Undo');
  });

  it('counts one gone at the press and one gone while the box is open', async () => {
    const app = await pressAfterGone('Category', 'a');
    await screen.findByRole('dialog');
    await app.peek("DELETE FROM entries WHERE id = 'b'");
    await action('Category').box?.(app);
    await app.settle();
    await expectWords(GONE.Category.all);
  });

  it('forgets the gone Entry of a box that was cancelled', async () => {
    const app = await pressAfterGone('Category', 'a');
    const dialog = within(await screen.findByRole('dialog'));
    await app.user.click(dialog.getByRole('button', { name: 'Cancel' }));
    await app.settle();
    await app.press('Clear');
    await app.tick('Gym', 'Cinema');
    await app.settle();
    await app.press('Category');
    await action('Category').box?.(app);
    await app.settle();
    await expectWords('2 changed to Housing.Undo');
  });
});
