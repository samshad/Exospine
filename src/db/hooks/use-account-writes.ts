import {
  type Account,
  type AccountId,
  binItemId,
  type Entry,
  usageTotal,
  type UtcMillis,
} from '@/domain';
import { newId } from '@/shared/lib/new-id';
import type { UseMutationResult } from '@tanstack/react-query';

import type { DbError } from '../client/db-client';
import { StorageError } from '../client/storage-error';
import { getAccountUsage } from '../repositories/account-stats-repository';
import { heldBack, rowExists } from '../repositories/guarded-delete-statements';
import {
  createAccountStatements,
  deleteAccountStatements,
  listAccounts,
  purgeableAccountBinItems,
  purgeAccountBinStatements,
  reorderAccountsStatements,
  undoDeleteAccountStatements,
  updateAccountStatement,
} from '../repositories/accounts-repository';
import { listAllBinItems } from '../repositories/recently-deleted-repository';
import { saveKeys } from '../save/save-keys';
import {
  goneWrite,
  type GoneResult,
  type UnaskedWrite,
  usePlannedWrite,
  voidWrite,
} from './planned-write';
import { LEDGER_REFRESH } from './ledger-refresh';
import { queryKeys } from './query-keys';
import { ACCOUNT_BIN_REFRESH } from './use-account-close';
import { useGuardedDelete, useReadThenWrite, useUndoDelete } from './read-then-write';
import {
  type CurrencyCheckedResult,
  type CurrencyCheckedRow,
  useCurrencyCheckedUpdate,
} from './use-currency-checked-update';

export {
  type CloseAccountInput,
  type CloseAccountResult,
  type CloseRebooked,
  type UndoCloseInput,
  type UndoCloseResult,
  useCloseAccount,
  useUndoCloseAccount,
} from './use-account-close';

export interface CreateAccountInput {
  account: Account;
  starting: Entry | null;
}

export interface ReorderAccountsInput {
  current: readonly Account[];
  orderedIds: readonly AccountId[];
}

export interface DeleteAccountInput {
  account: Account;
  /** The Primary Account before the delete; null when none was set. */
  primaryId: AccountId | null;
}

/** The bin item to Undo, or `gone` when the Account was already deleted (nothing written). */
export type DeleteAccountResult =
  { kind: 'deleted'; itemId: string; previousPrimary: AccountId | null } | GoneResult;

export interface UndoDeleteAccountInput {
  itemId: string;
  previousPrimary: AccountId | null;
}

const ACCOUNT_UPDATE: CurrencyCheckedRow<AccountId, Account> = {
  keyOf: saveKeys.accountUpdate,
  statement: updateAccountStatement,
  readStored: async (client, id) => (await listAccounts(client)).find((row) => row.id === id),
  invalidate: LEDGER_REFRESH,
};

/** One mutation per user action; every Account write refreshes Accounts and Entries. */
function useAccountWrite<Input, Output = void>(
  plan: (input: Input, now: UtcMillis) => UnaskedWrite<Output>,
  refreshPrimary = false,
): UseMutationResult<Output, DbError, Input> {
  return usePlannedWrite(plan, [
    ...LEDGER_REFRESH,
    ...(refreshPrimary ? [queryKeys.devicePreference('primaryAccountId')] : []),
  ]);
}

export function useCreateAccount(): UseMutationResult<void, DbError, CreateAccountInput> {
  return useAccountWrite(({ account, starting }, now) =>
    voidWrite(saveKeys.account(account.id), createAccountStatements(account, starting, now)),
  );
}

// jscpd:ignore-start -- L4 thin write wrappers
/** `currency-kept`: all but the currency was saved, because something uses the Account by now. */
export type UpdateAccountResult = CurrencyCheckedResult;

/** The edit of a stored Account; `onLate` and `onUnchecked` are those of `useCurrencyCheckedUpdate`. */
export const useUpdateAccount = (
  onLate?: (result: UpdateAccountResult) => void,
  onUnchecked?: () => void,
) => useCurrencyCheckedUpdate<AccountId, Account>(ACCOUNT_UPDATE, onLate, onUnchecked);

export function useReorderAccounts(): UseMutationResult<void, DbError, ReorderAccountsInput> {
  return useAccountWrite(({ current, orderedIds }, now) =>
    voidWrite(saveKeys.accountOrder, reorderAccountsStatements(current, orderedIds, now)),
  );
}

// jscpd:ignore-end
/**
 * Moves an unused open non-Default Account to Recently Deleted; resolves with Undo details. The
 * write is guarded in SQL: an Account that is now in use stays, and the delete fails as not saved.
 */
export function useDeleteAccount(): UseMutationResult<
  DeleteAccountResult,
  DbError,
  DeleteAccountInput
> {
  return useGuardedDelete<DeleteAccountInput, DeleteAccountResult>(
    async (client, { account, primaryId }, now) => {
      const [usage, live] = await Promise.all([
        getAccountUsage(client, account.id),
        rowExists(client, 'accounts', account.id),
      ]);
      const groupId = newId();
      const key = saveKeys.accountDelete(account.id);
      const result = {
        kind: 'deleted' as const,
        itemId: binItemId(groupId, account.id),
        previousPrimary: primaryId,
      };
      if (!live) return goneWrite(key);
      if (usageTotal(usage) > 0)
        throw new StorageError(new Error('Not deleted: the account is in use.'));
      return { key, statements: deleteAccountStatements(account, primaryId, now, groupId), result };
    },
    (client, { account }, result) =>
      result.kind === 'deleted'
        ? heldBack(client, 'accounts', account.id, result.itemId)
        : Promise.resolve(false),
    ACCOUNT_BIN_REFRESH,
  );
}

/** Undoes an Account delete when its Recently Deleted item is still present. */
export function useUndoDeleteAccount(): UseMutationResult<void, DbError, UndoDeleteAccountInput> {
  return useUndoDelete(
    (item, { itemId, previousPrimary }: UndoDeleteAccountInput, now) =>
      voidWrite(
        saveKeys.recentlyDeleted(itemId),
        undoDeleteAccountStatements(item, previousPrimary, now),
      ),
    ACCOUNT_BIN_REFRESH,
  );
}

/** Purges all Recently Deleted Entries and Transfers naming `accountId` (Transfers whole); returns purged count. */
export function usePurgeAccountDeletedEntries(): UseMutationResult<number, DbError, AccountId> {
  return useReadThenWrite(async (client, accountId, now) => {
    const items = await listAllBinItems(client);
    const statements = purgeAccountBinStatements(accountId, items, now);
    const purged = purgeableAccountBinItems(accountId, items).length;
    return {
      key: saveKeys.accountPurgeDeleted(accountId),
      statements,
      result: purged,
    };
  }, ACCOUNT_BIN_REFRESH);
}
