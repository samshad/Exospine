import type { Account } from '@/domain';
import type { UseMutationResult } from '@tanstack/react-query';

import type { DbError } from '../client/db-client';
import {
  type AccountMergeRefusal,
  mergeAccountStatements,
} from '../repositories/account-merge-statements';
import { saveKeys } from '../save/save-keys';
import { ACCOUNT_BIN_REFRESH } from './use-account-close';
import { type LateMerge, type MergeResult, useCheckedMerge } from './use-checked-merge';

export interface MergeAccountsInput {
  readonly source: Account;
  readonly target: Account;
}

export type LateMergeAccount = LateMerge<MergeAccountsInput, AccountMergeRefusal>;

/** Account Merge (`useCheckedMerge`). */
export function useMergeAccounts(
  onLate?: (late: LateMergeAccount) => void,
): UseMutationResult<MergeResult<AccountMergeRefusal>, DbError, MergeAccountsInput> {
  return useCheckedMerge(
    {
      table: 'accounts',
      sourceId: ({ source }) => source.id,
      key: ({ source }) => saveKeys.accountMerge(source.id),
      invalidate: ACCOUNT_BIN_REFRESH,
      statements: (client, { source, target }, now) =>
        mergeAccountStatements(client, source, target, now),
    },
    onLate,
  );
}
