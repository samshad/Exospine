// @vitest-environment node
import {
  BLOCK_MARKER_TEXT,
  BLOCK_REASON_TEXT,
  buildDeleteBundle,
  type CivilDate,
  DEFAULT_ACCOUNT_ID,
  editorActions,
  editorModeFor,
  type Entry,
  nothingChangedText,
  planAutoPay,
  planBatchPay,
  planBulk,
  resolutionBlock,
  SCHEDULE_KINDS,
  skipLine,
  utcMillis,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { deleteBundleStatements } from '../repositories/recently-deleted-repository';
import { testAccount } from '../testing/account-fixture';
import { testEntry } from '../testing/entry-fixture';
import { openLedger } from './overview-fixture';

const NOW = utcMillis(5000);
const ACCOUNTS = [testAccount({ id: DEFAULT_ACCOUNT_ID, isDefault: true })];
const PAYMENT = testEntry({ kind: 'tax-settlement', categoryId: null });
const BULK = { accounts: ACCOUNTS, categories: [], pickedKind: null };

/** A row only a hand-made file can hold: it waits, though it never may. */
const waiting = (over: Partial<Entry> = {}): Entry =>
  testEntry({
    kind: 'tax-settlement',
    categoryId: null,
    status: 'scheduled',
    scheduleKind: 'subscription',
    dueOn: '2026-12-01' as CivilDate,
    ...over,
  });

const payContext = {
  accounts: ACCOUNTS,
  books: [],
  categories: [],
  fallbackId: () => 'next',
  now: NOW,
  today: '2026-12-26' as CivilDate,
};

let client: DbClient | undefined;
afterEach(async () => {
  await client?.close();
  client = undefined;
});

describe('bulk actions on a tax payment or refund (#706)', () => {
  it.each(['category', 'copy'] as const)('%s says that nothing changed', (action) => {
    const plan = planBulk(action, [PAYMENT], BULK);
    expect(plan.eligible).toEqual([]);
    expect(nothingChangedText(plan.skipped)).toBe(
      'Nothing changed. 1 tax payment or refund skipped.',
    );
  });

  it('counts several of them', () => {
    expect(skipLine({ reason: 'tax-payment', count: 3 })).toBe(
      '3 tax payments or refunds skipped.',
    );
  });
});

describe('a waiting tax payment or refund (#706)', () => {
  it('says why it cannot be paid', () => {
    const block = resolutionBlock([waiting()], payContext);
    expect(block).toBe('tax-payment');
    expect(BLOCK_REASON_TEXT['tax-payment']).toBe("A tax payment or refund can't be scheduled.");
    expect(BLOCK_MARKER_TEXT['tax-payment']).toBe("Can't be paid");
  });

  it('is left alone by auto-pay, which pays an expense beside it', () => {
    const settings = { upcoming: true, repeating: true, subscriptions: true, originalDay: true };
    const run = (row: Entry) =>
      planAutoPay([row], { ...payContext, states: new Map(), settings }).paid;
    expect(run(waiting())).toBe(0);
    expect(run(waiting({ kind: 'standard' }))).toBe(1);
  });

  it('is left waiting and counted by "Pay all due"', () => {
    const paid = planBatchPay([waiting()], { ...payContext, kinds: SCHEDULE_KINDS });
    expect(paid).toEqual({ plans: [], loans: [], blocked: 1 });
  });

  it('can still be deleted', async () => {
    const row = waiting();
    expect(editorActions(editorModeFor(row, ACCOUNTS), 'none', false).delete).toBe(true);
    client = await openLedger([row]);
    const bundle = buildDeleteBundle(
      [{ type: 'entry', entry: row, categoryName: null }],
      NOW,
      'group-1',
    );
    await client.transaction(deleteBundleStatements(bundle));
    expect(await client.query('SELECT id FROM entries')).toEqual([]);
  });
});
