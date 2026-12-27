import {
  errorMessage,
  useAccounts,
  useAccountSummaries,
  useMergeAccounts,
  useTransfersBetweenAccountsCount,
} from '@/db';
import type { Account } from '@/domain';
import { mergedToastText } from '@/shared/lib/merge-texts';
import { toastIfNotKept, UncheckedSaveError } from '@/shared/lib/retrying-save';
import { guardSecondPress } from '@/shared/lib/second-press';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';

import type { AccountMergeActions } from '../model/account-details-data';
import {
  buildMergeTargets,
  MERGE_FAILED_TEXT,
  MERGE_UNCHECKED_TEXT,
  mergeRefusalText,
} from '../model/merge-account';

/** A merge the re-check refused: nothing was written. */
function showMergeRefusal(refusal: Parameters<typeof mergeRefusalText>[0]): void {
  toast.error(MERGE_FAILED_TEXT, { description: mergeRefusalText(refusal) });
}

function showMergeError(error: unknown): void {
  if (error instanceof UncheckedSaveError) toast.error(MERGE_UNCHECKED_TEXT);
  else toastIfNotKept(error, MERGE_FAILED_TEXT, errorMessage(error));
}

/** Container for Account Merge: target picker, Transfer-removal count, and atomic merge. */
export function useAccountMergeActions(source: Account): AccountMergeActions {
  const navigate = useNavigate();
  const accounts = useAccounts();
  const summaries = useAccountSummaries();
  // A kept merge ends after its press: the toast comes also when this page was left.
  const mergeMutation = useMergeAccounts((late) => {
    if (late.kind === 'refused') showMergeRefusal(late.refusal);
    else showMergeError(late.error);
  });
  const [pickerOpen, setPickerOpen] = useState(false);
  const [target, setTarget] = useState<Account | null>(null);

  const mergeTargets = useMemo(
    () => buildMergeTargets(source, accounts.data ?? [], summaries.data ?? new Map()),
    [source, accounts.data, summaries.data],
  );

  const transferCountQuery = useTransfersBetweenAccountsCount(source.id, target?.id ?? null);

  const onConfirmMerge = () => {
    if (target === null || mergeMutation.isPending || transferCountQuery.data === undefined) {
      return;
    }
    const pickedTarget = target;
    mergeMutation
      .mutateAsync({ source, target: pickedTarget })
      .then((result) => {
        if (result.kind === 'failed') throw result.error;
        setTarget(null);
        guardSecondPress();
        if (result.kind === 'refused') {
          showMergeRefusal(result.refusal);
          return;
        }
        void navigate(`/accounts/${pickedTarget.id}`, { replace: true });
        toast.success(mergedToastText(pickedTarget.name));
      })
      .catch((error: unknown) => {
        setTarget(null);
        guardSecondPress();
        showMergeError(error);
      });
  };

  return {
    mergePickerOpen: pickerOpen,
    mergeTargets,
    mergeTarget: target,
    mergeTransferCount: transferCountQuery.data ?? null,
    merging: mergeMutation.isPending,
    onOpenMerge: () => {
      setPickerOpen(true);
    },
    onCloseMergePicker: () => {
      setPickerOpen(false);
    },
    onPickMergeTarget: (picked) => {
      setPickerOpen(false);
      setTarget(picked);
    },
    onCloseMergeConfirm: () => {
      if (!mergeMutation.isPending) setTarget(null);
    },
    onConfirmMerge,
  };
}
