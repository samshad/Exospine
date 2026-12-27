import {
  type AccountId,
  closePlanItems,
  type EntryId,
  type LoanId,
  planAccountClose,
  utcMillis,
} from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { RefusedWriteError } from '../client/refused-write-error';
import { useMergeAccounts } from '../hooks/use-account-merge';
import { useCloseAccount } from '../hooks/use-account-writes';
import { accountMergeBatch as mergeAccountStatements } from './account-merge-batch';
import { listAccounts } from '../repositories/accounts-repository';
import { createEntryStatement, getTransferHalves } from '../repositories/entries-repository';
import { installmentsBackStatements } from '../repositories/loan-undo-repository';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { openBinDatabase } from '../testing/bin-fixture';
import { testTransfer } from '../testing/entry-fixture';
import { loanRow, loanStatement, testLoan } from '../testing/loan-fixture';
import { createMemoryClient } from '../testing/memory-client';
import { wrapperFor } from '../testing/query-wrapper';

const CLOSING = testAccount();
const OTHER = testAccount({ id: 'acc-other' as AccountId, name: 'Other' });
const FAR = testAccount({ id: 'acc-far' as AccountId, name: 'Far' });

async function openApp() {
  const storage = await createMemoryClient();
  const database = await openBinDatabase(() => Promise.resolve(storage));
  await storage.transaction([CLOSING, OTHER, FAR].map(accountStatement));
  const { result: hooks } = renderHook(
    () => ({ close: useCloseAccount(), merge: useMergeAccounts() }),
    { wrapper: wrapperFor(database) },
  );
  return { storage, hooks };
}

/** Every row that a refused write could have touched. */
const stored = (client: DbClient) =>
  Promise.all(
    ['accounts', 'entries', 'loans', 'recently_deleted', 'delete_markers'].map((table) =>
      client.query(`SELECT * FROM ${table} ORDER BY 1, 2`),
    ),
  );

/** The code of the check that refused the write; fails when it was saved or failed otherwise. */
async function refusedCode(write: () => Promise<unknown>) {
  const error: unknown = await write().then(
    () => 'saved',
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(RefusedWriteError);
  return (error as RefusedWriteError).refused.code;
}

it('a close whose old plan puts both halves of a Transfer on one Account is refused, a fresh one works', async () => {
  const { storage, hooks } = await openApp();
  await storage.transaction(
    testTransfer('t', CLOSING.id, FAR.id, { status: 'scheduled' }).map(createEntryStatement),
  );
  /** What the close dialog would write now, with its Transfer moved to `to`. */
  const planTo = async (to?: AccountId) => {
    const waiting = await getTransferHalves(storage, 't');
    const [item, ...more] = closePlanItems(CLOSING, waiting, await listAccounts(storage));
    if (item === undefined || more.length > 0) throw new Error('expected one Transfer');
    const accountId = to ?? item.targets[0]?.id;
    if (!item.targets.some(({ id }) => id === accountId) || accountId === undefined) {
      throw new Error('the dialog does not offer this Account');
    }
    const plan = planAccountClose([{ ...item, choice: { kind: 'move', accountId } }], CLOSING.id);
    return { accountId, targets: item.targets.map(({ id }) => id), plan };
  };
  const close = (plan: Awaited<ReturnType<typeof planTo>>['plan']) =>
    hooks.current.close.mutateAsync({
      account: CLOSING,
      primaryId: null,
      plan,
      viewedBookId: null,
    });
  const halves = () =>
    storage.query("SELECT id, account_id FROM entries WHERE transfer_group = 't' ORDER BY id");
  const isClosed = async () =>
    (await listAccounts(storage)).find(({ id }) => id === CLOSING.id)?.isClosed;

  // The dialog is open with "move to Other" while the other half moves to Other too.
  const old = await planTo(OTHER.id);
  await act(() => hooks.current.merge.mutateAsync({ source: FAR, target: OTHER }));
  const before = await stored(storage);
  expect(await act(() => refusedCode(() => close(old.plan)))).toBe('transfer-broken');
  expect(await stored(storage)).toEqual(before);
  expect(await isClosed()).toBe(false);

  const fresh = await planTo();
  expect(fresh.targets).not.toContain(OTHER.id);
  await act(() => close(fresh.plan));
  expect(await isClosed()).toBe(true);
  expect(await halves()).toEqual([
    { id: 't-in', account_id: OTHER.id },
    { id: 't-out', account_id: fresh.accountId },
  ]);
});

it('an Undo that puts a removed Installment back on a gone Account is refused', async () => {
  const { storage } = await openApp();
  const loanId = 'loan-1' as LoanId;
  const row = loanRow('installment', loanId, 'loan-payment', 25000, {
    accountId: CLOSING.id,
    status: 'scheduled',
    direction: 'inflow',
  });
  await storage.transaction([loanStatement(testLoan({ id: loanId, accountId: CLOSING.id }))]);
  const undo = { created: [], changed: [], before: [row], removed: ['installment' as EntryId] };
  const now = utcMillis(Date.now());
  const back = await installmentsBackStatements(storage, undo, now);
  await storage.transaction(await mergeAccountStatements(storage, CLOSING, OTHER, now));
  const before = await stored(storage);

  expect(await refusedCode(() => storage.transaction(back))).toBe('account-gone');
  expect(await stored(storage)).toEqual(before);
  expect(await storage.query('SELECT id FROM entries')).toEqual([]);
});
