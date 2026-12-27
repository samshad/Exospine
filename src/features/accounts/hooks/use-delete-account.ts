import { DELETE_UNDO_ICON, deleteTexts } from '@/components/domain';
import { heldRows } from '@/components/domain/held-rows';
import {
  useAccountUsage,
  useDeleteAccount,
  usePrimaryAccountId,
  usePurgeAccountDeletedEntries,
  useSaveState,
  useUndoDeleteAccount,
} from '@/db';
import { type Account, checkDelete, usageTotal } from '@/domain';
import { useHoldsAny } from '@/shared/hooks/use-held-saves';
import { toastIfNotKept } from '@/shared/lib/retrying-save';
import { guardSecondPress } from '@/shared/lib/second-press';
import { showUndoToast } from '@/shared/lib/undo-toast';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';

import type { AccountDeleteActions } from '../model/account-details-data';

/** Container for instant Account Delete (+ 5s Undo) and "Why can't I delete?" purge flow. */
export function useAccountDeleteActions(account: Account): AccountDeleteActions {
  const navigate = useNavigate();
  const usage = useAccountUsage(account.id);
  const primary = usePrimaryAccountId();
  const deleteMutation = useDeleteAccount();
  const undoMutation = useUndoDeleteAccount();
  const purgeMutation = usePurgeAccountDeletedEntries();
  const [cantDeleteOpen, setCantDeleteOpen] = useState(false);
  const deleteHeld = useHoldsAny(heldRows, [account.id]);
  const { failedSinceIdle, unsavedCount } = useSaveState();

  const canDelete = usage.data !== undefined && checkDelete(account, usageTotal(usage.data)).ok;

  const texts = deleteTexts('account');

  const onDelete = () => {
    if (deleteMutation.isPending || !canDelete) return;
    // Asked at the press too, which can come before the button is drawn off (#700).
    if (heldRows.holdsAny([account.id])) return;
    heldRows
      .hold([account.id], deleteMutation.mutateAsync({ account, primaryId: primary.data ?? null }))
      .then((result) => {
        void navigate('/accounts', { replace: true });
        if (result.kind === 'gone') return;
        const { itemId, previousPrimary } = result;
        showUndoToast(texts.done, {
          icon: DELETE_UNDO_ICON,
          undo: () => undoMutation.mutateAsync({ itemId, previousPrimary }),
          failedMessage: texts.undoFailed,
        });
      })
      .catch((error: unknown) => {
        toastIfNotKept(error, texts.failed);
      });
  };

  const onPurgeDeleted = () => {
    if (purgeMutation.isPending) return;
    purgeMutation
      .mutateAsync(account.id)
      .then(() => {
        setCantDeleteOpen(false);
        guardSecondPress();
        toast.success('Deleted entries removed');
      })
      .catch((error: unknown) => {
        setCantDeleteOpen(false);
        guardSecondPress();
        toastIfNotKept(error, 'Could not delete entries');
      });
  };

  return {
    usage: usage.data ?? null,
    canDelete,
    deleting: deleteMutation.isPending,
    deleteHeld,
    deleteWait: { kept: deleteHeld && failedSinceIdle, unsavedCount },
    cantDeleteOpen,
    onOpenCantDelete: () => {
      setCantDeleteOpen(true);
    },
    onCloseCantDelete: () => {
      if (!purgeMutation.isPending) setCantDeleteOpen(false);
    },
    purging: purgeMutation.isPending,
    onDelete,
    onPurgeDeleted,
  };
}
