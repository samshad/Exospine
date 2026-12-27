/** Each write of a Status, on a Transfer, through the net that keeps two waiting halves together (#737). */
import {
  type AccountId,
  type CivilDate,
  type Entry,
  type EntryId,
  payGroup,
  planResolution,
  RESOLUTION_FIELDS,
  type ResolveAction,
  undoOf,
  utcMillis,
} from '@/domain';
import { hasIdShape } from '@/domain/id-shape';
import { beforeEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { createEntryStatement, getTransferHalves } from '../repositories/entries-repository';
import {
  resolutionStatements,
  stampPlan,
  undoResolutionStatements,
} from '../repositories/schedule-statements';
import { updateTransferStatements } from '../repositories/transfer-statements';
import { buildBackupSnapshot } from '../snapshot/export-snapshot';
import { restoreBackupSnapshot } from '../snapshot/restore-snapshot';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { openBinDatabase } from '../testing/bin-fixture';
import { testTransfer } from '../testing/entry-fixture';
import { createMemoryClient } from '../testing/memory-client';

const A = 'a' as AccountId;
const B = 'b' as AccountId;
const DUE = '2026-12-20' as CivilDate;
const WAITING = { status: 'scheduled', scheduleKind: 'upcoming', dueOn: DUE } as const;
const PAID = utcMillis(9000);

let client: DbClient;
const halves = () => getTransferHalves(client, 't');
const statuses = async () => (await halves()).map((half) => half.status).sort();
const ids = () => ({ newId: () => crypto.randomUUID() as EntryId, now: PAID });

async function store(pair: readonly Entry[]) {
  await client.transaction(pair.map(createEntryStatement), { unchecked: true });
}

/** The write of Mark paid, Skip or Auto-pay for `rows`, as one plan. */
function settle(rows: readonly Entry[], action: ResolveAction, onlyIfDueAsRead = false) {
  const plan = stampPlan(
    action === 'pay'
      ? payGroup(rows, DUE, ids())
      : planResolution(rows, {
          action,
          paidOn: DUE,
          amount: null,
          fromNowOn: false,
          nextIds: rows.map(() => ids().newId()),
          nextGroup: 'next',
          now: PAID,
        }),
    PAID,
  );
  return { plan, statements: resolutionStatements(plan, RESOLUTION_FIELDS, { onlyIfDueAsRead }) };
}

const undo = (plan: ReturnType<typeof settle>['plan']) =>
  client.transaction(undoResolutionStatements(undoOf(plan, PAID), utcMillis(9500)));

beforeEach(async () => {
  const memory = await createMemoryClient();
  client = memory;
  await openBinDatabase(() => Promise.resolve(memory));
  await client.transaction([A, B].map((id) => accountStatement(testAccount({ id, name: id }))));
});

describe('a pair whose halves both wait', () => {
  beforeEach(() => store(testTransfer('t', A, B, WAITING)));

  it.each([
    ['paid', 'pay', false],
    ['skipped', 'skip', false],
    ['paid by Auto-pay', 'pay', true],
  ] as const)('is refused when one half alone is %s', async (_, action, auto) => {
    const [first] = await halves();
    if (first === undefined) throw new Error('no half');
    await expect(
      client.transaction(settle([first], action, auto).statements),
    ).rejects.toMatchObject({ refused: { code: 'transfer-broken' } });
    expect(await statuses()).toEqual(['scheduled', 'scheduled']);
  });

  it.each(['pay', 'skip'] as const)('takes both halves through %s and its Undo', async (action) => {
    const { plan, statements } = settle(await halves(), action);
    await client.transaction(statements);
    // The save kept after a lost answer is sent again: it writes nothing.
    await client.transaction(statements);
    const settled = action === 'pay' ? 'posted' : 'skipped';
    expect(await statuses()).toEqual([settled, settled]);
    await undo(plan);
    expect(await statuses()).toEqual(['scheduled', 'scheduled']);
  });
});

it('the Undo of the payment of the waiting half of a paid and waiting pair is saved', async () => {
  const [out, into] = testTransfer('t', A, B, WAITING);
  await store([{ ...out, status: 'posted' }, into]);
  const waiting = (await halves()).filter((half) => half.status === 'scheduled');
  const { plan, statements } = settle(waiting, 'pay');
  await client.transaction(statements);
  expect(await statuses()).toEqual(['posted', 'posted']);
  await undo(plan);
  expect(await statuses()).toEqual(['posted', 'scheduled']);
});

// The app reads such a half as no Transfer, or not at all, and pays the other one alone. A refusal
// would stop the whole Auto-pay run, every day.
it.each([
  ['is no Transfer', "kind = 'standard'"],
  ['has an unknown kind', "kind = 'other'"],
  ['has another currency', "currency = '?'"],
  ['has an id with a space', "id = 't in'"],
  ['has an id that is too long', 'id = id || hex(zeroblob(40))'],
])('one waiting half is paid alone when the other half %s', async (_, change) => {
  await store(testTransfer('t', A, B, WAITING));
  await client.transaction([{ sql: `UPDATE entries SET ${change} WHERE id = 't-in'` }], {
    unchecked: true,
  });
  const out = (await halves()).filter((half) => half.id === 't-out');
  await client.transaction(settle(out, 'pay', true).statements);
  expect(
    await client.query("SELECT status FROM entries WHERE transfer_group = 't' ORDER BY id"),
  ).toEqual([{ status: 'scheduled' }, { status: 'posted' }]);
});

// The id rule stands twice: `hasIdShape` for the app, and in SQL in `bothWait` of `ledger-check.ts`.
it.each([
  ['plain', 'half1', true],
  ['with - and _', 'Half-1_b', true],
  ['of 64 characters', 'x'.repeat(64), true],
  ['of 65 characters', 'x'.repeat(65), false],
  ['with a space', 'half 1', false],
  ['with an accent', 'hälf', false],
])('the net guards a pair exactly when the app reads the id: %s', async (_, id, readable) => {
  await store(testTransfer('t', A, B, WAITING));
  await client.transaction([{ sql: "UPDATE entries SET id = ? WHERE id = 't-in'", params: [id] }], {
    unchecked: true,
  });
  const read = await halves();
  const out = read.filter((half) => half.id === 't-out');
  const refusal: unknown = await client
    .transaction(settle(out, 'pay', true).statements)
    .then(() => null)
    .catch((error: unknown) => error);

  expect(hasIdShape(id)).toBe(readable);
  expect(read.some((half) => half.id === id)).toBe(readable);
  if (readable) expect(refusal).toMatchObject({ refused: { code: 'transfer-broken' } });
  else expect(refusal).toBeNull();
});

it('the editor turns a paid pair back to waiting, both halves at once', async () => {
  await store(testTransfer('t', A, B));
  const [first, second] = await halves();
  if (first === undefined || second === undefined) throw new Error('no halves');
  await client.transaction(
    updateTransferStatements(
      [
        { ...first, ...WAITING },
        { ...second, ...WAITING },
      ],
      ['status', 'scheduleKind', 'dueOn'],
    ),
  );
  expect(await statuses()).toEqual(['scheduled', 'scheduled']);
});

it('a Backup restores a paid and waiting pair as it is', async () => {
  const [out, into] = testTransfer('t', A, B, WAITING);
  await store([{ ...out, status: 'posted' }, into]);
  const snapshot = await buildBackupSnapshot(client, { exportedAt: 1_700_000_000_000 });
  const rawText = JSON.stringify(snapshot);

  const fresh = await openBinDatabase();
  const restored = await restoreBackupSnapshot(fresh, { rawText, byteLength: rawText.length });

  expect(restored).toMatchObject({ ok: true });
  const after = await getTransferHalves(fresh.client, 't');
  expect(after.map((half) => half.status).sort()).toEqual(['posted', 'scheduled']);
});
