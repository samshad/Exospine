import {
  useAccounts,
  useBooks,
  useCloseAccount,
  usePrimaryAccountId,
  useUndoCloseAccount,
  useWaitingEntries,
} from '@/db';
import {
  type Account,
  type AccountClosePlan,
  ALL_BOOKS_SCOPE,
  checkAccountAction,
  type CloseChoice,
  closePlanItems,
  type Entry,
  planAccountClose,
  type TotalAmount,
  viewedBookOf,
} from '@/domain';
import { totalAmountText, useFormatting, useViewedScope } from '@/components/domain';
import { heldBinItems, holdEntries } from '@/components/domain/held-entries';
import { toastIfNotKept } from '@/shared/lib/retrying-save';
import { guardSecondPress } from '@/shared/lib/second-press';
import { showUndoToast } from '@/shared/lib/undo-toast';
import { LockIcon } from 'lucide-react';
import { createElement, useRef, useState } from 'react';
import { toast } from 'sonner';

import {
  closedToast,
  closeFailedToast,
  closeText,
  closeTitle,
  choiceOf,
  chosenFor,
  closeWarning,
  planItemData,
  undoFailedToast,
  undoStayedToast,
  undoUncheckedToast,
} from '../model/close-account';
import type { CloseAccountData } from '../model/close-account-data';
import { primaryMoveStands, rememberPrimaryMove } from './primary-move';

/** Container for the Close dialog: one close with its plan, then a 5-second Undo that runs once. */
export function useCloseAccountDialog(
  account: Account,
  balance: TotalAmount,
  onClose: () => void,
): CloseAccountData | null {
  const { registry, settings } = useFormatting();
  const primary = usePrimaryAccountId();
  const accounts = useAccounts();
  const waiting = useWaitingEntries({
    scope: ALL_BOOKS_SCOPE,
    dueBy: null,
    kinds: null,
    accountId: account.id,
  });
  const books = useBooks();
  const scope = useViewedScope();
  const close = useCloseAccount();
  const sayStayed = ({ stayed, transfers = 0 }: { stayed: number; transfers?: number }) => {
    if (stayed + transfers > 0) toast(undoStayedToast(account.name, stayed, transfers));
  };
  const undo = useUndoCloseAccount(sayStayed, () => {
    toast.error(undoUncheckedToast(account.name));
  });
  const [picks, setPicks] = useState<ReadonlyMap<string, CloseChoice>>(new Map());
  const [reading, setReading] = useState(false);
  const guard = useRef(false);
  const found = registry.find(account.currency);
  if (!found.ok || accounts.isPending || books.isPending || waiting.isPending) return null;
  const currency = found.value;
  const amountText = (row: Entry) => totalAmountText(row.amount, currency, { settings });
  const balanceText = totalAmountText(balance, currency, { settings });
  const itemsFor = (rows: readonly Entry[]) =>
    closePlanItems(account, rows, accounts.data ?? []).map((item) => chosenFor(item, picks));
  const items = itemsFor(waiting.data ?? []);

  const pick = (item: (typeof items)[number], value: string) => {
    const choice = choiceOf(value, item);
    setPicks((now) => new Map([...now, ...item.rows.map((row) => [row.id, choice] as const)]));
  };

  const viewedBookId = viewedBookOf(scope, books.data ?? [])?.id ?? null;

  const write = (plan: AccountClosePlan, rows: readonly Entry[]) =>
    close
      .mutateAsync({ account, primaryId: primary.data ?? null, plan, viewedBookId })
      .then(({ previousPrimary, groupId, before, rebooked }) => {
        const moved = previousPrimary === account.id ? rememberPrimaryMove() : null;
        onClose();
        guardSecondPress();
        showUndoToast(closedToast(account.name, rebooked), {
          icon: createElement(LockIcon, { className: 'size-4' }),
          undo: () =>
            holdEntries(
              rows,
              heldBinItems.hold(
                before.goalItems.map((item) => item.id),
                undo.mutateAsync({
                  accountId: account.id,
                  plan,
                  groupId,
                  before,
                  previousPrimary:
                    moved !== null && primaryMoveStands(moved) ? previousPrimary : null,
                }),
              ),
            ).then(sayStayed),
          failedMessage: undoFailedToast(account.name),
          uncheckedMessage: undoUncheckedToast(account.name),
        });
      })
      .catch((error: unknown) => {
        onClose();
        guardSecondPress();
        toastIfNotKept(error, closeFailedToast(account.name));
      });

  // The waiting rows are read again here: one paid in another tab since the dialog opened must not
  // be stopped, and one that appeared since is shown first instead of moved unseen.
  const confirm = () => {
    if (guard.current || close.isPending || !checkAccountAction(account, 'close').ok) return;
    guard.current = true;
    setReading(true);
    const release = () => {
      guard.current = false;
      setReading(false);
    };
    void waiting
      .refetch()
      .then(({ data, isError }) => {
        if (isError || data === undefined) {
          onClose();
          guardSecondPress();
          toastIfNotKept(new Error('read failed'), closeFailedToast(account.name));
          return undefined;
        }
        const shown = new Set(items.flatMap((item) => item.rows.map((row) => row.id)));
        const fresh = itemsFor(data);
        if (fresh.some((item) => item.rows.some((row) => !shown.has(row.id)))) {
          return undefined;
        }
        return write(
          planAccountClose(fresh, account.id),
          fresh.flatMap((item) => item.rows),
        );
      })
      .finally(release);
  };

  return {
    title: closeTitle(account.name),
    text: closeText(balanceText, items.length > 0),
    warning: closeWarning(balance, account.type, (value) =>
      totalAmountText(value, currency, { settings }),
    ),
    items: items.flatMap(
      (item) =>
        planItemData(item, account, amountText, (v) => {
          pick(item, v);
        }) ?? [],
    ),
    saving: reading || close.isPending,
    confirm,
    cancel: () => {
      if (!reading && !close.isPending) onClose();
    },
  };
}
