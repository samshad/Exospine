import { holdPaymentsOf } from '@/components/domain/held-payments';
import {
  errorMessage,
  type RestoreOutcome,
  useAccounts,
  useRestoreGroup,
  useRestoreItem,
  useRestoreLinkChoice,
} from '@/db';
import { useReadTaxPaidAgain } from '@/db/tax';
import type { Account, AccountId, RecentlyDeletedItem } from '@/domain';
import { withLostLinks } from '@/domain/recently-deleted/lost-link-text';
import { useState } from 'react';
import { useWriteOnce } from '@/shared/hooks/use-write-once';
import { DeclinedWriteError, toastIfNotKept, UncheckedSaveError } from '@/shared/lib/retrying-save';
import { guardSecondPress } from '@/shared/lib/second-press';
import { toast } from 'sonner';
import { goneTextFor } from '@/shared/lib/undo-gone';

import {
  goneText,
  type LinkNoun,
  groupRestoreText,
  type Refusal,
  refusalFor,
  RESTORE_UNCHECKED_TEXT,
  restoredText,
  restoreFailedText,
} from '../model/restore-messages';
import { entriesOfItems, useHeldItems } from './use-held-items';
import { useLateRestore } from './use-late-restore';

const failureText = (error: unknown) =>
  error instanceof UncheckedSaveError
    ? RESTORE_UNCHECKED_TEXT
    : restoreFailedText(errorMessage(error));

/** What a restore left open: the Account picker, a refusal, or a Transfer's contents. */
export type RestoreStep =
  | {
      kind: 'closed-account';
      itemId: string;
      targets: readonly Account[];
      preselect: AccountId | null;
    }
  /** `linkedId`: the Recently Deleted item that "Restore both" brings back too. */
  | { kind: 'link-in-bin'; itemId: string; linkedId: string; noun: LinkNoun; name: string }
  | { kind: 'refusal'; itemId: string; refusal: Refusal; withoutLoan: boolean }
  | { kind: 'contents'; itemId: string };

/** Restore one and Restore all, and the dialogs a conflict opens (ADR 0021, plan §6). */
export function useRestoreFlow(items: readonly RecentlyDeletedItem[]) {
  const accounts = useAccounts();
  const isHeld = useHeldItems();
  const readPaid = useReadTaxPaidAgain();
  const { rememberPressed, rememberPressedGroup, tellLateItem, tellLateGroup } = useLateRestore();
  const restoreItem = useRestoreItem(tellLateItem);
  const restoreGroup = useRestoreGroup(tellLateGroup);
  const linkWrites = {
    budget: {
      both: useRestoreLinkChoice('budget', 'with', tellLateItem),
      without: useRestoreLinkChoice('budget', 'without', tellLateItem),
    },
    goal: {
      both: useRestoreLinkChoice('goal', 'with', tellLateItem),
      without: useRestoreLinkChoice('goal', 'without', tellLateItem),
    },
    loan: {
      both: useRestoreLinkChoice('loan', 'with', tellLateItem),
      without: useRestoreLinkChoice('loan', 'without', tellLateItem),
    },
  };
  const [step, setStep] = useState<RestoreStep | null>(null);
  /** One restore at a time, whichever button started it. */
  const once = useWriteOnce();

  /**
   * The row goes and the next one moves up under the finger, so a quick second press does nothing,
   * also after a restore straight from the row. The list was read again by now.
   */
  const closeAfterWrite = () => {
    setStep(null);
    guardSecondPress();
  };

  const settle = (outcome: RestoreOutcome, item: RecentlyDeletedItem, itemId: string) => {
    if (outcome.kind === 'restored') {
      closeAfterWrite();
      toast(withLostLinks(restoredText(item), 1, outcome.lost));
    } else if (outcome.kind === 'gone') {
      closeAfterWrite();
      toast(goneText);
    } else if (outcome.check.kind === 'account-closed') {
      const { targets, preselect } = outcome.check;
      setStep({ kind: 'closed-account', itemId, targets, preselect });
    } else if (outcome.check.kind === 'budget-in-recently-deleted') {
      const { budgetItemId: linkedId, budgetName: name } = outcome.check;
      setStep({ kind: 'link-in-bin', itemId, linkedId, noun: 'budget', name });
    } else if (outcome.check.kind === 'goal-in-recently-deleted') {
      const { goalItemId: linkedId, goalName: name } = outcome.check;
      setStep({ kind: 'link-in-bin', itemId, linkedId, noun: 'goal', name });
    } else if (outcome.check.kind === 'loan-in-recently-deleted') {
      const { loanItemId: linkedId, loanName: name } = outcome.check;
      setStep({ kind: 'link-in-bin', itemId, linkedId, noun: 'loan', name });
    } else {
      const refusal = refusalFor(outcome.check, item, accounts.data ?? []);
      const withoutLoan = outcome.withoutLoan === true;
      setStep(refusal === null ? null : { kind: 'refusal', itemId, refusal, withoutLoan });
    }
  };

  const failed = (error: unknown) => {
    // "Cancel" on the filed-return question: the dialog below stays, with its picked Account.
    if (error instanceof DeclinedWriteError) return;
    setStep(null);
    // Straight from the row nothing moved: the next press there is a real retry.
    if (step !== null) guardSecondPress();
    toastIfNotKept(error, failureText(error));
  };

  /** A tax payment that comes back holds its filing until the write is settled (#706). */
  const holding = <T>(coming: readonly RecentlyDeletedItem[], write: Promise<T>) =>
    holdPaymentsOf(entriesOfItems(coming), write, readPaid);

  const restoreOne = (itemId: string, targetAccountId?: AccountId) => {
    const item = items.find((candidate) => candidate.id === itemId);
    if (item === undefined || isHeld([item])) return;
    rememberPressed(item);
    once(() =>
      holding(
        [item],
        restoreItem.mutateAsync(
          targetAccountId === undefined ? { itemId } : { itemId, targetAccountId },
        ),
      ),
    )
      ?.then((outcome) => {
        settle(outcome, item, itemId);
      })
      .catch(failed);
  };

  /** The Budget, Goal or Loan dialog's two buttons: bring the linked item back too, or restore the Entry without it. */
  const restoreLinkChoice = (itemId: string, noun: LinkNoun, choice: 'both' | 'without') => {
    const item = items.find((candidate) => candidate.id === itemId);
    const write = linkWrites[noun][choice];
    const linkedId = choice === 'both' && step?.kind === 'link-in-bin' ? step.linkedId : null;
    if (item === undefined) return;
    const coming = [item, ...items.filter(({ id }) => id === linkedId)];
    if (isHeld(coming)) return;
    rememberPressed(item);
    once(() => holding(coming, write.mutateAsync(itemId)))
      ?.then((outcome) => {
        settle(outcome, item, itemId);
      })
      .catch(failed);
  };

  const restoreAll = (groupId: string) => {
    const group = items.filter((item) => item.groupId === groupId);
    if (isHeld(group)) return;
    rememberPressedGroup(groupId, group.length);
    once(() => holding(group, restoreGroup.mutateAsync(groupId)))
      ?.then(({ restored, kept, lost }) => {
        guardSecondPress();
        toast(
          restored + kept === 0
            ? goneTextFor(group.length)
            : groupRestoreText(restored, kept, lost),
        );
      })
      .catch((error: unknown) => {
        toastIfNotKept(error, failureText(error));
      });
  };

  return {
    accounts: accounts.data ?? [],
    step,
    closeStep: () => {
      setStep(null);
    },
    openContents: (itemId: string) => {
      setStep({ kind: 'contents', itemId });
    },
    restoreOne,
    restoreLinkChoice,
    restoreAll,
    busy:
      restoreItem.isPending ||
      restoreGroup.isPending ||
      Object.values(linkWrites).some((pair) => pair.both.isPending || pair.without.isPending),
  };
}
