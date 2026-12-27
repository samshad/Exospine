/**
 * #702: the app over accounts counted on 25 December, today 26 December, with the strip's words.
 * The app remembers each count itself, as on a Device, before the test changes anything.
 */
import type { Statement } from '@/db';
import { accountStatement, entrySeed, testAccount, testEntry } from '@/db/testing';
import type { AccountId, CategoryId, CivilDate, EntryId, MinorUnits } from '@/domain';
import { screen, waitFor } from '@testing-library/react';
import { expect, vi } from 'vitest';

import { openKeptApp } from './kept-app';

export const TODAY_NOON = new Date('2026-12-26T15:00:00Z');

export function fakeToday(): void {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date', 'setTimeout', 'clearTimeout'] });
  vi.setSystemTime(TODAY_NOON);
}

export const account = (id: string, name: string) =>
  accountStatement(testAccount({ id: id as AccountId, name }));

/** A Posted Entry of `amount` minor units, below zero for money out. */
export function row(
  id: string,
  accountId: string,
  amount: number,
  date: string,
  fix = false,
): Statement[] {
  return entrySeed([
    testEntry({
      id: id as EntryId,
      accountId: accountId as AccountId,
      amount: Math.abs(amount) as MinorUnits,
      occurredOn: date as CivilDate,
      direction: amount < 0 ? 'outflow' : 'inflow',
      categoryId: fix ? null : ('cat-groceries' as CategoryId),
      title: id,
      ...(fix ? { kind: 'balance-correction' as const } : {}),
    }),
  ]);
}

/** Counted at $2,340.17 on 25 December, with $50.00 spent on the 20th. */
export const counted = (id: string, name: string): Statement[] => [
  account(id, name),
  ...row(`${id}-pay`, id, 230000, '2026-12-10'),
  ...row(`${id}-old`, id, -5000, '2026-12-20'),
  ...row(`${id}-fix`, id, 9017, '2026-12-25', true),
];

export const words = (name: string, was: string, now: string, date = 'Dec 25, 2026') =>
  `You counted ${name} on ${date}. Changes dated before then moved the balance on that day from ${was} to ${now}. Keep ${was}?`;

/** The strip after the count itself was moved from `from` to `to`. */
export const movedWords = (name: string, from: string, to: string, kept: string, now: string) =>
  `You moved the count of ${name} from ${from} to ${to}. The balance on ${to} is now ${now}, not the ${kept} the count stands for. Keep ${kept} on ${to}?`;

export const strips = () =>
  screen.queryAllByText(/^You (counted|moved the count of) /).map((node) => node.textContent);

export const keepButton = () => screen.getByRole('button', { name: 'Keep balance' });

export async function openCountedApp(path: string, seed: readonly Statement[], watches = 1) {
  const app = await openKeptApp(path, seed);
  const stored = () =>
    app.query<{ value: string }>(
      "SELECT value FROM device_preferences WHERE key = 'countedBalances'",
    );
  const remembered = async () => {
    const [kept] = await stored();
    return Object.keys(JSON.parse(kept?.value ?? '{}') as object).length;
  };
  if (watches > 0) {
    await waitFor(async () => {
      expect(await remembered()).toBe(watches);
    });
  }
  return {
    ...app,
    stored,
    /** The one strip now shown says `text`. */
    strip: (text: string) =>
      waitFor(() => {
        expect(strips()).toEqual([text]);
      }),
    noStrip: () =>
      waitFor(() => {
        expect(strips()).toEqual([]);
      }),
    /** The rows "Keep balance" or a hand count wrote, oldest first. */
    written: () =>
      app.query<{ account_id: string; amount: number; direction: string; occurred_on: string }>(
        `SELECT account_id, amount, direction, occurred_on FROM entries
         WHERE kind = 'balance-correction' AND id NOT LIKE '%-fix' ORDER BY rowid`,
      ),
  };
}

export type CountedApp = Awaited<ReturnType<typeof openCountedApp>>;
