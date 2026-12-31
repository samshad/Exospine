/** A held read of the ticked rows that fails, or finds them gone or in two currencies. */
import { accountStatement, entrySeed, testAccount, testEntry } from '@/db/testing';
import type { AccountId, CivilDate, CurrencyCode, EntryId } from '@/domain';
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { toasts } from './helpers/bulk-undo';
import { action, changed, HELD, openBar, pressDuringRead, matching } from './helpers/held-bar';
import { startClock } from './helpers/schedule-app';

beforeEach(() => {
  startClock();
  window.sessionStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('the read a press waits for', () => {
  it.each(HELD)('%s: fails, is told, keeps the ticks, and the next press works', async (name) => {
    const app = await pressDuringRead(name);
    app.fail();
    await app.settle();
    app.control.failReads = null;
    await app.settle();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await app.seen()).toEqual([]);
    expect(toasts()).toHaveLength(1);
    expect(toasts()[0]).not.toMatch(action(name).done);
    expect(await app.box('Rent')).toBeChecked();
    expect(await app.box('Gym')).toBeChecked();
    const { button, box, wrote } = action(name);
    await app.press(button);
    await app.settle();
    if (box) {
      await box(app);
      await app.settle();
    }
    expect(await app.seen()).toEqual(matching(wrote));
  });

  it.each(HELD)('%s: says "Nothing changed." when both ticked are gone', async (name) => {
    const app = await pressDuringRead(name);
    await app.peek("DELETE FROM entries WHERE id IN ('a', 'b')");
    app.release();
    await app.settle();
    expect(toasts()).toEqual([expect.stringMatching(/^Nothing changed\./)]);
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
    expect(await app.seen()).toEqual([...changed('DELETE', 'a'), ...changed(event, 'b')].sort());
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
