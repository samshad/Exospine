/**
 * A Category Limit, a change of the Budget's currency and a limit mode switch that wait together:
 * the limit typed is stored in the form the switch gives it, or the person is told (#700).
 */
import type * as Testing from '@/db/testing';
import { act, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { KEPT_LINE } from './helpers/kept-app';
import {
  type App,
  changeCurrency,
  openPlan,
  PETS,
  storedCurrency,
  storedLimit,
  typeLimit,
} from './helpers/limit-currency';

/** The writes that reached storage and the check of the limit, in the order they ran. */
const ran = vi.hoisted((): string[] => []);
vi.mock('@/db/testing', async (importOriginal) => {
  const real = await importOriginal<typeof Testing>();
  return {
    ...real,
    createMemoryClient: async (): ReturnType<typeof Testing.createMemoryClient> => {
      const client = await real.createMemoryClient();
      const query = client.query.bind(client);
      const transaction = client.transaction.bind(client);
      client.query = (sql, params) => {
        // `limitHeldBack` only: the Budget's own save has a check too.
        if (sql.includes('FROM budget_category_limits') && sql.includes('limit_mode <>'))
          ran.push('limit check');
        return query(sql, params);
      };
      client.transaction = (statements, options) => {
        const sql = statements.map((statement) => statement.sql).join(';');
        const params = statements.flatMap((statement) => statement.params ?? []);
        if (sql.includes('UPDATE budgets SET limit_mode')) ran.push('switch');
        else if (sql.includes('INSERT INTO budget_category_limits')) ran.push('limit');
        else if (params.includes('JPY') || params.includes('USD')) ran.push('currency');
        return transaction(statements, options);
      };
      return client;
    },
  };
});

beforeEach(() => {
  // The timers too: the retry after 30 s is the one the app has.
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date', 'setTimeout', 'clearTimeout'] });
});
afterEach(() => {
  vi.useRealTimers();
});

const NOT_SAVED = "Couldn't save Zed Pets. Nothing was changed.";

/** What sends the two changes that wait, once storage works again. */
const TRIGGERS = ['the 30 s retry', 'the press of the switch'] as const;
type Trigger = (typeof TRIGGERS)[number];

async function pressMode(app: App, name: 'Amount' | 'Percent') {
  await app.go('/plan/budgets/b-1/limits');
  await app.user.click(await screen.findByRole('radio', { name }));
  await app.settle();
}

/** The limit typed, its first try refused; then the currency, if any; then the switch. */
async function pressAll(
  trigger: Trigger,
  from: 'Amount' | 'Percent',
  typed: string,
  currency: 'JPY' | 'USD' | null,
) {
  const app =
    from === 'Amount'
      ? await openPlan(30000)
      : await openPlan(null, 7500, { limitMode: 'percentage' });
  ran.length = 0;
  app.refuseOnly(PETS);
  await typeLimit(app, typed);
  await screen.findByText(KEPT_LINE);
  if (currency !== null) await changeCurrency(app, currency, '400');
  // Landed, or nothing: the limit still waits. The stored one is one stamp up only where the
  // currency change rescaled it, an amount to yen.
  const waiting = from === 'Amount' && currency === 'JPY' ? 1 : 0;
  expect(ran).toEqual(currency === null ? [] : ['currency']);
  expect(await storedCurrency(app)).toBe(currency ?? 'CAD');
  expect(app.unsaved()).toBe(1);
  expect((await storedLimit(app))?.updated_at).toBe(waiting);

  const to = from === 'Amount' ? 'Percent' : 'Amount';
  if (trigger === 'the press of the switch') app.work();
  await pressMode(app, to);
  if (trigger === 'the 30 s retry') {
    expect(app.unsaved()).toBe(2);
    expect((await storedLimit(app))?.updated_at).toBe(waiting);
    app.work();
    await act(() => vi.advanceTimersByTimeAsync(30_000));
    await app.settle();
  }
  expect(app.unsaved()).toBe(0);
  return app;
}

/** `typed` is what the pressed limit is after the switch. */
async function storedOrTold(app: App, typed: Record<string, number | null>) {
  const limit = await storedLimit(app);
  const stored = Object.entries(typed).every(([column, value]) => limit?.[column] === value);
  const told = screen.queryAllByText(NOT_SAVED).length;
  expect({ stored, told, limit, ran }).toMatchObject(
    told === 0 ? { stored: true, told: 0 } : { stored: false, told: 1 },
  );
}

describe.each(TRIGGERS)('sent by %s', (trigger) => {
  // Typed 75.00 of 400 is 18.75%; typed 50% of 400 is 200 yen.
  it.each([
    ['Amount to Percent, CAD to JPY', 'Amount', '75', 'JPY', { limit_share: 1875 }],
    ['Percent to Amount, CAD to JPY', 'Percent', '50', 'JPY', { limit_amount: 200 }],
    ['Amount to Percent, CAD to USD', 'Amount', '75', 'USD', { limit_share: 1875 }],
  ] as const)('%s: the limit is stored or told', async (_, from, typed, currency, wanted) => {
    const app = await pressAll(trigger, from, typed, currency);
    // The order meant: the currency first, the limit refused by it, the switch last.
    expect(ran.slice(0, 3)).toEqual(['currency', 'limit', 'switch']);
    await storedOrTold(app, wanted);
  });

  it('without a currency change the limit is stored, then switched', async () => {
    const app = await pressAll(trigger, 'Amount', '75', null);
    // The switch was planned before the limit landed, so it is held back and planned again.
    expect(ran.filter((step) => step !== 'limit check')).toEqual(['limit', 'switch', 'switch']);
    await storedOrTold(app, { limit_share: 1875 });
    expect(screen.queryByText(NOT_SAVED)).toBeNull();
  });

  it('a limit that landed, checked after the switch, is not called unsaved', async () => {
    // 300 is the limit stored, so the switch planned before it is not held back and lands first.
    const app = await pressAll(trigger, 'Amount', '300', null);
    expect(ran).toEqual(['limit', 'switch', 'limit check']);
    await storedOrTold(app, { limit_share: 7500 });
    expect(screen.queryByText(NOT_SAVED)).toBeNull();
  });
});
