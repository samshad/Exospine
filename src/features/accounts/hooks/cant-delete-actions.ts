import type { DeleteDialogAction } from '@/components/domain';
import { MERGE_INTO_LABEL } from '@/shared/lib/merge-texts';
import type { AccountId } from '@/domain';

import type { CantDeleteCopy } from '../model/cant-delete';

export interface CantDeleteActionInput {
  readonly accountId: AccountId;
  readonly copy: CantDeleteCopy;
  readonly canClose: boolean;
  readonly canMerge: boolean;
  readonly onClose: () => void;
  readonly onPurge: () => void;
  readonly onCloseAccount: () => void;
  readonly onMerge: () => void;
}

/** Maps the Account-only ways forward to the shared dialog's action list, in button order. */
export function buildCantDeleteActions(input: CantDeleteActionInput): DeleteDialogAction[] {
  const { accountId, copy, canClose, canMerge, onClose } = input;
  const actions: DeleteDialogAction[] = [];
  if (copy.onlyDeleted) {
    actions.push({
      key: 'purge',
      label: 'Delete them for good',
      variant: 'default',
      onSelect: input.onPurge,
    });
  }
  if (canClose) {
    actions.push({
      key: 'close',
      label: 'Close account',
      variant: 'outline',
      onSelect: () => {
        onClose();
        input.onCloseAccount();
      },
    });
  }
  if (canMerge) {
    actions.push({
      key: 'merge',
      label: MERGE_INTO_LABEL,
      variant: 'outline',
      onSelect: () => {
        onClose();
        input.onMerge();
      },
    });
  }
  if (copy.hasLiveEntries) {
    actions.push({
      key: 'entries',
      label: 'Show entries',
      variant: 'outline',
      to: `/entries?account=${accountId}`,
    });
  }
  return actions;
}
