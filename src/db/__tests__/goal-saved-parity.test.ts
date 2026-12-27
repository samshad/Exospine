// @vitest-environment node
import {
  type CurrencyCode,
  type Entry,
  type GoalId,
  goalSaved,
  type MinorUnits,
  TOO_LARGE,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { goalSavedTotals } from '../repositories/goals-repository';
import { goalStatement, testGoal } from '../testing/goal-fixture';
import { made, openLedger, transferHalves } from './overview-fixture';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const GOAL = testGoal({ id: 'g1' as GoalId, targetAmount: 10000 as MinorUnits });
const amount = (n: number) => n as MinorUnits;
const linked = (key: string, over: Partial<Entry> = {}) =>
  made(key, '2026-12-05', { goalId: 'g1', direction: 'inflow', ...over });

const transfer = (group: string, over: Partial<Entry> = {}) =>
  transferHalves(group, '2026-12-05', { goalId: 'g1', amount: amount(2500), ...over });

/** Each case is a Ledger the domain and the SQL must read to the same Saved. */
const CASES: [string, Entry[]][] = [
  ['no Entries', []],
  ['Posted Inflow', [linked('a', { amount: amount(4000) })]],
  [
    'Posted Outflow Withdrawal',
    [
      linked('a', { amount: amount(4000) }),
      linked('w', { direction: 'outflow', amount: amount(1500) }),
    ],
  ],
  [
    'Withdrawal alone goes below zero',
    [linked('w', { direction: 'outflow', amount: amount(700) })],
  ],
  [
    'Scheduled never counts',
    [linked('a', { amount: amount(4000) }), linked('s', { status: 'scheduled' })],
  ],
  [
    'Skipped never counts',
    [linked('a', { amount: amount(4000) }), linked('k', { status: 'skipped' })],
  ],
  [
    'other currency never counts',
    [linked('a', { amount: amount(4000) }), linked('u', { currency: 'USD' as CurrencyCode })],
  ],
  [
    'Transfer with both halves linked counts its incoming half',
    transferHalves('tg', '2026-12-05', { goalId: 'g1', amount: amount(2500) }),
  ],
  [
    'Transfer with the outgoing half alone counts nothing',
    transferHalves('tg', '2026-12-05', { amount: amount(2500) }).map((half) =>
      half.direction === 'outflow' ? { ...half, goalId: 'g1' } : half,
    ),
  ],
  [
    'a mix with Transfers put in and taken out',
    [
      linked('a', { amount: amount(4000) }),
      linked('w', { direction: 'outflow', amount: amount(300) }),
      ...transfer('in'),
      ...transfer('out', { goalTakesOut: true, amount: amount(700) }),
      ...transfer('next', { goalTakesOut: true, status: 'scheduled' }),
      ...transfer('skip', { goalTakesOut: true, status: 'skipped' }),
      ...transfer('usd', { goalTakesOut: true, currency: 'USD' as CurrencyCode }),
    ],
  ],
  ['exact target', [linked('a', { amount: amount(10000) })]],
  ['past target', [linked('a', { amount: amount(12000) })]],
  [
    'another Goal never counts',
    [linked('a', { amount: amount(4000) }), linked('o', { goalId: 'g2' })],
  ],
  [
    'balance correction never counts',
    [
      linked('a', { amount: amount(4000) }),
      linked('c', { kind: 'balance-correction', categoryId: null }),
    ],
  ],
];

describe('goalSaved and goalSavedTotals agree', () => {
  it.each(CASES)('%s', async (_name, entries) => {
    client = await openLedger(entries);
    await client.transaction([goalStatement(GOAL)]);
    const sql = await goalSavedTotals(client, GOAL);
    expect(sql.saved).toBe(goalSaved(GOAL, entries));
  });

  it('agrees on a too-large amount taken out', async () => {
    const huge = ['x', 'y', 'z'].flatMap((key) =>
      transfer(key, { goalTakesOut: true, amount: amount(Number.MAX_SAFE_INTEGER - 1) }),
    );
    client = await openLedger(huge);
    await client.transaction([goalStatement(GOAL)]);
    expect(goalSaved(GOAL, huge)).toBe(TOO_LARGE);
    expect((await goalSavedTotals(client, GOAL)).saved).toBe(TOO_LARGE);
  });

  it('agrees on a too-large Saved', async () => {
    const huge = Array.from({ length: 3 }, (_, i) =>
      linked(`h${String(i)}`, { amount: amount(Number.MAX_SAFE_INTEGER - 1) }),
    );
    client = await openLedger(huge);
    await client.transaction([goalStatement(GOAL)]);
    expect((await goalSavedTotals(client, GOAL)).saved).toBe(TOO_LARGE);
    expect(goalSaved(GOAL, huge)).toBe(TOO_LARGE);
  });
});
