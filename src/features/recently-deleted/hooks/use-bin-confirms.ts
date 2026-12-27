import { errorMessage, useDeleteForever, useEmptyRecentlyDeleted } from '@/db';
import type { RecentlyDeletedItem } from '@/domain';
import { toastIfNotKept } from '@/shared/lib/retrying-save';
import { guardSecondPress } from '@/shared/lib/second-press';
import { useState } from 'react';
import { toast } from 'sonner';

import {
  deleteFailedText,
  deletedForeverText,
  emptiedText,
  emptyFailedText,
  goneText,
} from '../model/restore-messages';
import { useHeldItems } from './use-held-items';

export type BinConfirm = { kind: 'forever'; itemId: string } | { kind: 'empty' };

/** Delete forever and Empty now: each asks first, then writes and tells the owner. */
export function useBinConfirms(items: readonly RecentlyDeletedItem[]) {
  const deleteForever = useDeleteForever();
  const isHeld = useHeldItems();
  const emptyBin = useEmptyRecentlyDeleted();
  const [confirm, setConfirm] = useState<BinConfirm | null>(null);

  const confirmForever = (itemId: string) => {
    const item = items.find((candidate) => candidate.id === itemId);
    setConfirm(null);
    guardSecondPress();
    if (item === undefined || isHeld([item])) return;
    deleteForever
      .mutateAsync(itemId)
      .then((dropped) => {
        toast(dropped ? deletedForeverText(item.title) : goneText);
      })
      .catch((error: unknown) => {
        toastIfNotKept(error, deleteFailedText(errorMessage(error)));
      });
  };

  const confirmEmpty = () => {
    setConfirm(null);
    guardSecondPress();
    emptyBin
      .mutateAsync()
      .then(() => {
        toast(emptiedText);
      })
      .catch((error: unknown) => {
        toastIfNotKept(error, emptyFailedText(errorMessage(error)));
      });
  };

  return {
    confirm,
    ask: setConfirm,
    cancel: () => {
      setConfirm(null);
    },
    confirmForever,
    confirmEmpty,
    busy: deleteForever.isPending || emptyBin.isPending,
  };
}
