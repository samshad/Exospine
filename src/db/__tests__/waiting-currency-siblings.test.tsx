import {
  type Account,
  type AccountId,
  type CurrencyCode,
  type Entry,
  type EntryId,
  type ImportPlan,
  type LoanId,
  type MinorUnits,
} from '@/domain';
import { renderHook } from '@testing-library/react';
import { expect, it } from 'vitest';

import { useMergeAccounts } from '../hooks/use-account-merge';
import { useCloseAccount, useUpdateAccount } from '../hooks/use-account-writes';
import { useAutoPayRun } from '../hooks/use-auto-pay-run';
import { useBulkCopy } from '../hooks/use-bulk-copy-writes';
import { useBulkEdit, useUndoBulkEdit } from '../hooks/use-bulk-edit-writes';
import { useCopyEntry } from '../hooks/use-copy-writes';
import { useCorrectBalance } from '../hooks/use-correct-balance';
import { useCsvImport } from '../hooks/use-csv-import';
import { useSaveEntry } from '../hooks/use-entries';
import { usePayLoan } from '../hooks/use-loan-actions';
import { useCreateLoan } from '../hooks/use-loan-writes';
import { useSaveTransfer } from '../hooks/use-transfer-writes';
import { listAccounts } from '../repositories/accounts-repository';
import { createEntryStatement } from '../repositories/entries-repository';
import { getSelectionRows } from '../repositories/selection-rows';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { testEntry, testTransfer } from '../testing/entry-fixture';
import { testLoan } from '../testing/loan-fixture';
import { wrapperFor } from '../testing/query-wrapper';
import { open } from './currency-writes-setup';
import { TODAY } from './installment-race-setup';
import { date, LOAN } from './loan-action-setup';

const CAD = 'CAD' as CurrencyCode;
const USD = 'USD' as CurrencyCode;
/** The Account whose change to USD waits; nothing uses it. */
const ID = 'a1' as AccountId;
const OTHER = 'a2' as AccountId;
const CLOSED = 'a3' as AccountId;
const account = (id: AccountId, name: string, over: Partial<Account> = {}) =>
  testAccount({ id, name, currency: CAD, ...over });
const CHANGED = account(ID, 'Renamed', { currency: USD });

const onOther = testEntry({ id: 'old' as EntryId, accountId: OTHER });
const later = testEntry({
  id: 'later' as EntryId,
  accountId: OTHER,
  status: 'scheduled',
  occurredOn: date('2027-03-01'),
});
const onClosed = testEntry({ id: 'shut' as EntryId, accountId: CLOSED });
const fresh = testEntry({ id: 'new' as EntryId, accountId: ID });

const stage = async (seeds: readonly Entry[] = []) => {
  const app = await open(true);
  await app.db.transaction([
    accountStatement(account(ID, 'Cash')),
    accountStatement(account(OTHER, 'Bank')),
    accountStatement(account(CLOSED, 'Old', { isClosed: true })),
    ...[onOther, later, onClosed, ...seeds].map(createEntryStatement),
  ]);
  const { result } = renderHook(
    () => ({
      account: useUpdateAccount(),
      entry: useSaveEntry(),
      transfer: useSaveTransfer(),
      copy: useCopyEntry(),
      bulkCopy: useBulkCopy(),
      bulkEdit: useBulkEdit(),
      undoBulk: useUndoBulkEdit(),
      csv: useCsvImport(),
      payLoan: usePayLoan(),
      loan: useCreateLoan(),
      correct: useCorrectBalance(),
      merge: useMergeAccounts(),
      close: useCloseAccount(),
      autoPay: useAutoPayRun(),
    }),
    { wrapper: wrapperFor(app.database) },
  );
  const move = async (id: string, accountId: AccountId) => ({
    rows: await getSelectionRows(app.db, [id]),
    pick: { action: 'account' as const, accountId, viewedBookId: null },
  });
  /** What the Account came to, and the currencies of the amounts on it. */
  const outcome = async () => {
    const stored = (await listAccounts(app.db)).find((row) => row.id === ID);
    const entries = await app.db.query<{ currency: string }>(
      'SELECT DISTINCT currency FROM entries WHERE account_id = ?',
      [ID],
    );
    return {
      name: stored?.name,
      currency: stored?.currency,
      amounts: entries.map((row) => row.currency),
      unsaved: app.unsaved(),
    };
  };
  return { ...app, screen: () => result.current, move, outcome };
};
type App = Awaited<ReturnType<typeof stage>>;

/** Every press that puts money in CAD on the Account while its change to USD waits. */
const PRESSES: Record<string, (app: App) => Promise<unknown>> = {
  'a new Entry': (app) =>
    app.screen().entry.mutateAsync({ entry: fresh, learned: null, next: [], isNew: true }),
  'a Transfer': (app) =>
    app.screen().transfer.mutateAsync({
      kind: 'create',
      halves: testTransfer('tg', OTHER, ID),
      next: [],
    }),
  'a copy': (app) => app.screen().copy.mutateAsync(fresh),
  'a bulk copy': async (app) =>
    app.screen().bulkCopy.mutateAsync({
      rows: await getSelectionRows(app.db, ['shut']),
      targetId: ID,
      viewedBookId: null,
    }),
  'a bulk move': async (app) => app.screen().bulkEdit.mutateAsync(await app.move('old', ID)),
  'a CSV import': (app) =>
    app.screen().csv.mutateAsync({
      booksToCreate: [],
      accountsToCreate: [],
      categoriesToCreate: [],
      entriesToSave: [fresh],
      attachmentsToSave: [],
    } as unknown as ImportPlan),
  'a Loan payment': (app) =>
    app.screen().payLoan.mutateAsync({
      loanId: LOAN,
      seen: null,
      amount: 25000,
      date: TODAY,
      today: TODAY,
      accountId: ID,
      paying: app.first.id,
    }),
  'a new Loan paid out from it': (app) =>
    app.screen().loan.mutateAsync({
      loan: testLoan({ id: 'loan-9' as LoanId, accountId: ID, startMode: 'account' }),
      startOn: TODAY,
    }),
  'a Balance Correction': (app) =>
    app.screen().correct.mutateAsync({
      entry: {
        ...fresh,
        kind: 'balance-correction',
        categoryId: null,
        amount: 5000 as MinorUnits,
      },
      seen: 0,
    }),
  'a merge into it': (app) =>
    app.screen().merge.mutateAsync({
      source: account(OTHER, 'Bank'),
      target: account(ID, 'Cash'),
    }),
  'a close that moves waiting Entries to it': (app) =>
    app.screen().close.mutateAsync({
      account: account(OTHER, 'Bank'),
      primaryId: null,
      plan: { moves: [{ ids: [later.id], from: OTHER, to: ID }], stops: [] },
      viewedBookId: null,
    }),
};

const KEPT = { name: 'Renamed', currency: 'CAD', amounts: ['CAD'], unsaved: 0 };

it.each(Object.entries(PRESSES))(
  '%s in CAD while the change to USD waits: the Account keeps CAD and gets its new name',
  async (_what, press) => {
    const app = await stage();
    await app.keep(() => app.screen().account.mutateAsync(CHANGED));
    await app.keep(() => press(app));
    await app.storageBack();
    expect(await app.outcome()).toEqual(KEPT);
  },
);

it('Undo of a bulk move away from it, while the change to USD waits', async () => {
  const app = await stage([fresh]);
  const { token } = await app.screen().bulkEdit.mutateAsync(await app.move('new', OTHER));
  if (token === null) throw new Error('nothing was moved');
  await app.keep(() => app.screen().account.mutateAsync(CHANGED));
  await app.keep(() => app.screen().undoBulk.mutateAsync(token));
  await app.storageBack();
  expect(await app.outcome()).toEqual(KEPT);
});

it('auto-pay on it: the waiting Entry that it pays already keeps the currency', async () => {
  const due = { ...fresh, status: 'scheduled', occurredOn: date('2027-01-05') } as const;
  const app = await stage([due]);
  await app.keep(() => app.screen().account.mutateAsync(CHANGED));
  await app.storageBack();
  await app.screen().autoPay.mutateAsync({ today: TODAY });
  expect(await app.outcome()).toEqual(KEPT);
});
