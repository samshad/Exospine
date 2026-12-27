import {
  DeleteDialog,
  LoadError,
  MergeConfirmDialog,
  MergePickerDialog,
  MoneyAmount,
} from '@/components/domain';
import { type Account, checkAccountAction } from '@/domain';
import { mergeConfirmTitle, mergePickerTitle } from '@/shared/lib/merge-texts';

import { CloseAccountDialog } from './CloseAccountDialog';
import { CorrectBalanceDialog } from './CorrectBalanceDialog';
import { AccountDetailsView, AccountNotFoundView } from './components/AccountDetailsView';
import { buildCantDeleteActions } from './hooks/cant-delete-actions';
import { buildCantDeleteCopy } from './model/cant-delete';
import { DETAILS_LOAD_FAILED_TEXT } from './model/account-messages';
import {
  mergeConfirmBody,
  mergeConfirmTransferText,
  mergePickerEmptyText,
} from './model/merge-account';
import { useAccountDetails, useAccountLookup } from './hooks/use-account-details';
import { useAccountPeriod } from './hooks/use-account-period';

function AccountDetailsLoaded({
  account,
  search,
}: {
  account: Account;
  search?: string | undefined;
}) {
  const { picker, cycleQuery } = useAccountPeriod(search);
  const data = useAccountDetails(account, picker.period, cycleQuery);
  const target = data.mergeTarget;
  const transferLine =
    target === null || data.mergeTransferCount === null
      ? null
      : mergeConfirmTransferText(data.mergeTransferCount, account.name, target.name);
  const copy = data.usage === null ? null : buildCantDeleteCopy(account.name, data.usage);
  const cantDelete =
    copy === null ? null : (
      <DeleteDialog
        open={data.cantDeleteOpen}
        title={copy.title}
        message={copy.message}
        note={copy.note}
        busy={data.purging}
        onClose={data.onCloseCantDelete}
        actions={buildCantDeleteActions({
          accountId: account.id,
          copy,
          canClose: checkAccountAction(account, 'close').ok,
          canMerge: !account.isClosed && !account.isDefault,
          onClose: data.onCloseCantDelete,
          onPurge: data.onPurgeDeleted,
          onCloseAccount: data.onCloseAccount,
          onMerge: data.onOpenMerge,
        })}
      />
    );
  // The Cycle start day is read first: no Cycle is ever worked out from the default day.
  if (cycleQuery.isPending) return null;
  return (
    <AccountDetailsView
      data={data}
      picker={picker}
      dialogs={
        <>
          <CorrectBalanceDialog
            account={account}
            open={data.correcting}
            onClose={data.onCorrectClose}
          />
          <CloseAccountDialog
            account={data.closing ? account : null}
            balance={data.balance}
            onClose={data.onCloseAccountDone}
          />
          {cantDelete}
          <MergePickerDialog
            open={data.mergePickerOpen}
            title={mergePickerTitle(account.name)}
            emptyText={mergePickerEmptyText(account.currency)}
            options={data.mergeTargets.map((option) => ({
              key: option.account.id,
              value: option.account,
              label: option.account.name,
              detail: option.lastFour,
              trailing: (
                <MoneyAmount
                  value={option.balance}
                  currency={option.account.currency}
                  className="shrink-0 font-medium tabular-nums"
                />
              ),
            }))}
            onSelect={data.onPickMergeTarget}
            onClose={data.onCloseMergePicker}
          />
          <MergeConfirmDialog
            open={target !== null}
            title={target === null ? '' : mergeConfirmTitle(target.name)}
            body={target === null ? '' : mergeConfirmBody(account.name, target.name)}
            lines={transferLine === null ? [] : [transferLine]}
            merging={data.merging}
            ready={data.mergeTransferCount !== null}
            onConfirm={data.onConfirmMerge}
            onClose={data.onCloseMergeConfirm}
          />
        </>
      }
    />
  );
}

/** The details of the Account with this id (as it appears in the address). */
export function AccountDetails({
  accountId,
  search,
}: {
  accountId: string;
  search?: string | undefined;
}) {
  const lookup = useAccountLookup(accountId);
  if (lookup.status === 'found') {
    return <AccountDetailsLoaded account={lookup.account} search={search} />;
  }
  if (lookup.status === 'loading') return null;
  if (lookup.status === 'error') {
    return <LoadError message={DETAILS_LOAD_FAILED_TEXT} onRetry={lookup.retry} />;
  }
  return <AccountNotFoundView />;
}
