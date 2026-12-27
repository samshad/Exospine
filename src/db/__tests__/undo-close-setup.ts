import {
  type AccountId,
  type CloseChoice,
  closePlanItems,
  type Entry,
  type LoanId,
  planAccountClose,
} from '@/domain';
import { act } from '@testing-library/react';
import { expect, vi } from 'vitest';

import { listAccounts } from '../repositories/accounts-repository';
import { ENTRY_SELECT } from '../repositories/entry-columns';
import { type EntryRow, rowToEntry } from '../repositories/entry-row';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { loanRow, loanStatement, testLoan } from '../testing/loan-fixture';
import { INSTALLMENTS, LOAN } from './loan-action-setup';
import { lent, type LoanApp, openLoanApp } from './undo-loan-setup';

export const account = testAccount();
export const other = testAccount({ id: 'acc-2' as AccountId, name: 'Savings' });
/** An Installments Loan on the Account that closes. */
export const ON_ACCOUNT = { ...INSTALLMENTS, countedCategoryId: null, accountId: account.id };

/** Moves the device clock a second on: all of this happens while the Undo toast is open. */
export const wait = () => vi.setSystemTime(Date.now() + 1000);

export const waitingRows = async (app: LoanApp): Promise<Entry[]> => {
  const rows = await app.storage.query<EntryRow>(
    `SELECT ${ENTRY_SELECT} FROM entries WHERE status = 'scheduled' ORDER BY occurred_on, id`,
  );
  return rows.flatMap((row) => rowToEntry(row) ?? []);
};
export const idsOf = (rows: readonly Entry[]) => rows.map((row) => row.id).sort();

export const respread = async (app: LoanApp, loanId: LoanId = LOAN) => {
  wait();
  const result = await act(() => app.hooks.current.respread.mutateAsync({ loanId }));
  expect(result.kind).toBe('done');
};

/** A "lend more" row on top of the 1,000.00, and one plan of 4 Installments over all of it. */
export const planWith = (more: Entry) => async (app: LoanApp) => {
  await app.add(more);
  await respread(app);
};
export const more500 = lent('more', 50000);

export const LOAN_2 = 'loan-2' as LoanId;
/** A second Loan of 1,000.00 with 4 waiting Installments on the same Account. */
export const secondLoan = async (app: LoanApp) => {
  await app.storage.transaction([loanStatement(testLoan({ ...ON_ACCOUNT, id: LOAN_2 }))]);
  await app.add(loanRow('start-2', LOAN_2, 'loan-principal', 100000));
  await respread(app, LOAN_2);
};

const isClosed = async (app: LoanApp) =>
  (await listAccounts(app.storage)).find(({ id }) => id === account.id)?.isClosed;

interface CloseCase {
  /** Changes the data before the close. */
  readonly prepare?: (app: LoanApp) => Promise<unknown>;
  /** What the person picks for one waiting row; "stop" when left out. */
  readonly choose?: (row: Entry, index: number) => CloseChoice;
  /** The Account that closes is the Primary one. */
  readonly primary?: boolean;
}

/** 1,000.00 lent from the Account, 4 x 250.00 waiting; then the Account is closed. */
export async function closedAccount({ prepare, choose, primary = false }: CloseCase = {}) {
  const app = await openLoanApp([], ON_ACCOUNT);
  await app.storage.transaction([accountStatement(account), accountStatement(other)]);
  await respread(app);
  await prepare?.(app);
  const old = await waitingRows(app);
  wait();
  const plan = planAccountClose(
    closePlanItems(account, old, await listAccounts(app.storage)).map((item, index) => {
      const [row] = item.rows;
      const choice = row === undefined ? undefined : choose?.(row, index);
      return { ...item, choice: choice ?? { kind: 'stop' as const } };
    }),
    account.id,
  );
  const { groupId, before, previousPrimary } = await act(() =>
    app.hooks.current.closeAccount.mutateAsync({
      account,
      primaryId: primary ? account.id : null,
      plan,
      viewedBookId: null,
    }),
  );
  expect(await isClosed(app)).toBe(true);
  const undoClose = () => {
    wait();
    return act(() =>
      app.hooks.current.undoClose.mutateAsync({
        accountId: account.id,
        previousPrimary,
        plan,
        groupId,
        before,
      }),
    );
  };
  return { app, old, groupId, undoClose };
}

/** What the person has after the Undo; `bin` holds only what the close stopped. */
export const outcome = async (app: LoanApp, groupId: string) => {
  const rows = await waitingRows(app);
  const bin = await app.storage.query<{ id: string }>(
    'SELECT item_id AS id FROM recently_deleted WHERE group_id = ? ORDER BY item_id',
    [groupId],
  );
  return {
    closed: await isClosed(app),
    waiting: idsOf(rows),
    waitingSum: rows.reduce((sum, row) => sum + row.amount, 0),
    bin: bin.map(({ id }) => id),
  };
};
