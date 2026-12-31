/** A held read of the ticked rows that fails, or finds them gone or in two currencies. */
import { accountStatement, entrySeed, testAccount, testEntry } from '@/db/testing';
import type { AccountId, CivilDate, CurrencyCode, EntryId } from '@/domain';
import { screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { expectToast, toasts } from './helpers/bulk-undo';
import { GONE } from './helpers/gone-words';
import {
  action,
  type ActionName,
  changed,
  HELD,
  openBar,
  pressDuringRead,
  matching,
} from './helpers/held-bar';
import { startClock } from './helpers/schedule-app';

beforeEach(() => {
  startClock();
  window.sessionStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
});

/** What the person is told when the read fails. */
const FAILED: Partial<Record<ActionName, RegExp>> = {
  Delete: /^Could not delete the selected entries\.$/,
  Category: /^Could not change the category\.$/,
  Account: /^Could not move the selected entries\.$/,
  Book: /^Could not move the selected entries\.$/,
  'Remove from this budget':
    /^Couldn't remove the entries from this budget\. Nothing was changed\.$/,
  'Remove from this goal': /^Couldn't remove the entries from this goal\. Nothing was changed\.$/,
};

describe('the read a press waits for', () => {
  it.each(HELD)('%s: fails, is told, keeps the ticks, and the next press works', async (name) => {
    const app = await pressDuringRead(name);
    app.fail();
    await expectToast(FAILED[name] ?? /^$/);
    app.control.failReads = null;
    await app.settle();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await app.seen()).toEqual([]);
    await expectToast(FAILED[name] ?? /^$/);
    expect(await app.box('Rent')).toBeChecked();
    expect(await app.box('Gym')).toBeChecked();
    const { button, box, wrote } = action(name);
    await app.press(button);
    await app.settle();
    if (box) {
      await box(app);
      await app.settle();
    }
    await waitFor(async () => {
      expect(await app.seen()).toEqual(matching(wrote));
    });
  });

  it.each(HELD)('%s: says that nothing changed when both ticked are gone', async (name) => {
    const app = await pressDuringRead(name);
    await app.peek("DELETE FROM entries WHERE id IN ('a', 'b')");
    app.release();
    await app.settle();
    await waitFor(() => {
      expect(toasts()).toEqual([GONE[name].all]);
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    // Only the two deletes made behind the screen.
    expect(await app.seen()).toEqual(changed('DELETE', 'a', 'b'));
  });

  it.each(HELD)('%s: does the Entry that is left when one is gone', async (name) => {
    const app = await pressDuringRead(name);
    await app.peek("DELETE FROM entries WHERE id = 'a'");
    app.release();
    await app.settle();
    const { box } = action(name);
    if (box) {
      await box(app);
      await app.settle();
    }
    const event = name === 'Delete' ? 'DELETE' : 'UPDATE';
    await waitFor(async () => {
      expect(await app.seen()).toEqual([...changed('DELETE', 'a'), ...changed(event, 'b')].sort());
    });
    await waitFor(() => {
      expect(toasts()).toEqual([`${GONE[name].one}Undo`]);
    });
  });
});

describe('two currencies ticked', () => {
  const dollars = [
    accountStatement(
      testAccount({ id: 'usd' as AccountId, name: 'Dollars', currency: 'USD' as CurrencyCode }),
    ),
    ...entrySeed([
      testEntry({
        id: 'u' as EntryId,
        title: 'Dollar lunch',
        accountId: 'usd' as AccountId,
        currency: 'USD' as CurrencyCode,
        occurredOn: '2026-12-08' as CivilDate,
      }),
    ]),
  ];

  it('Account pressed during the read shows the reason and opens no box', async () => {
    const app = await openBar('Account', dollars);
    await app.tick('Rent');
    await app.settle();
    const held = app.hold();
    await app.tick('Dollar lunch');
    await app.press('Account');
    held.release();
    await app.settle();
    expect(screen.queryByRole('dialog')).toBeNull();
    const reason = 'Select entries in one currency to move.';
    expect(screen.getAllByText(reason)[0]).toBeVisible();
    expect(screen.getByRole('button', { name: 'Account' })).toHaveAccessibleDescription(reason);
    expect(await app.seen()).toEqual([]);
  });
});
