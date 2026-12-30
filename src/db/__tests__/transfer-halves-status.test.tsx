/** Both halves of a Transfer keep one Status; a pair stored with two is never locked (#737). */
import {
  type AccountId,
  buildDeleteBundle,
  type CivilDate,
  type Entry,
  payGroup,
  RESOLUTION_FIELDS,
  utcMillis,
  waitingGroups,
} from '@/domain';
import { beforeEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { createEntryStatement, getTransferHalves } from '../repositories/entries-repository';
import { deleteBundleStatements } from '../repositories/recently-deleted-repository';
import { planRestoreItem } from '../repositories/recently-deleted-restore';
import { resolutionStatements } from '../repositories/schedule-statements';
import { updateTransferStatements } from '../repositories/transfer-statements';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { openBinDatabase } from '../testing/bin-fixture';
import { testTransfer } from '../testing/entry-fixture';
import { createMemoryClient } from '../testing/memory-client';
import { IN, openApp, OUT } from './csv-import-setup';

const A = 'a' as AccountId;
const B = 'b' as AccountId;
const DUE = '2026-12-20' as CivilDate;
const WAITING = { status: 'scheduled', scheduleKind: 'upcoming', dueOn: DUE } as const;

let client: DbClient;
const halves = () => getTransferHalves(client, 't');
const statuses = async () => (await halves()).map((half) => half.status);

async function store(pair: readonly Entry[]) {
  await client.transaction(pair.map(createEntryStatement), { unchecked: true });
}

beforeEach(async () => {
  const memory = await createMemoryClient();
  client = memory;
  await openBinDatabase(() => Promise.resolve(memory));
  await client.transaction([A, B].map((id) => accountStatement(testAccount({ id, name: id }))));
});

describe('a Transfer whose halves both wait', () => {
  it.each(['posted', 'skipped'])('is refused when only one half becomes %s', async (status) => {
    await store(testTransfer('t', A, B, WAITING));
    await expect(
      client.transaction([{ sql: `UPDATE entries SET status = '${status}' WHERE id = 't-out'` }]),
    ).rejects.toMatchObject({ refused: { code: 'transfer-broken' } });
    expect(await statuses()).toEqual(['scheduled', 'scheduled']);
  });

  it('is saved when both halves change in one write', async () => {
    await store(testTransfer('t', A, B, WAITING));
    await client.transaction([
      { sql: "UPDATE entries SET status = 'posted' WHERE id = 't-out'" },
      { sql: "UPDATE entries SET status = 'posted' WHERE id = 't-in'" },
    ]);
    expect(await statuses()).toEqual(['posted', 'posted']);
  });
});

describe('a Transfer already stored with one half paid and one waiting', () => {
  beforeEach(async () => {
    const [out, into] = testTransfer('t', A, B, WAITING);
    await store([{ ...out, status: 'posted' }, into]);
  });

  it('can be edited', async () => {
    const [first, second] = await halves();
    if (first === undefined || second === undefined) throw new Error('no halves');
    await client.transaction(
      updateTransferStatements(
        [
          { ...first, title: 'Rent', amount: 500 as Entry['amount'] },
          { ...second, title: 'Rent', amount: 500 as Entry['amount'] },
        ],
        ['title', 'amount'],
      ),
    );
    expect(await halves()).toMatchObject([{ amount: 500 }, { amount: 500 }]);
  });

  it('is right again after the waiting half is paid', async () => {
    const [group] = waitingGroups(await halves());
    if (group === undefined) throw new Error('nothing waits');
    const ctx = { fallbackId: () => 'n', now: utcMillis(9000), stamp: 'now' as const };
    await client.transaction(resolutionStatements(payGroup(group, DUE, ctx), RESOLUTION_FIELDS));
    expect(await statuses()).toEqual(['posted', 'posted']);
  });

  it('can be deleted, and comes back from Recently Deleted', async () => {
    const target = { type: 'transfer', halves: await halves(), fromName: 'a', toName: 'b' };
    const bundle = buildDeleteBundle([target] as never, utcMillis(5000), 'g');
    await client.transaction(deleteBundleStatements(bundle));
    expect(await halves()).toHaveLength(0);
    const plan = await planRestoreItem(client, 'g:t', utcMillis(9_000_000));
    await client.transaction(plan.statements);
    expect((await statuses()).sort()).toEqual(['posted', 'scheduled']);
  });

  it('is still refused another amount on one half, or the loss of one half', async () => {
    for (const sql of [
      "UPDATE entries SET amount = 1 WHERE id = 't-out'",
      "DELETE FROM entries WHERE id = 't-out'",
    ])
      await expect(client.transaction([{ sql }])).rejects.toMatchObject({
        refused: { code: 'transfer-broken' },
      });
  });
});

it('a CSV file with one half paid and one waiting is saved as it says', async () => {
  const app = await openApp();
  const plan = app.plan(OUT, IN.replace('posted', 'scheduled'));
  await app.save(plan);
  expect(await app.entry('out')).toMatchObject({ status: 'posted', transferGroup: 'tg-1' });
  expect(await app.entry('in')).toMatchObject({ status: 'scheduled', transferGroup: 'tg-1' });
});
