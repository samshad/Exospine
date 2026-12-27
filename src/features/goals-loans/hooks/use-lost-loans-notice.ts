import {
  type LateLostRows,
  type LostGroup,
  lostGroups,
  useLostLoans,
  useRemoveLostRows,
} from '@/db/loans';
import { captureOpener, type Opener } from '@/shared/lib/focus-opener';
import { PAGE_UNCHECKED_TEXT } from '@/shared/lib/unchecked-text';
import { useRef, useState } from 'react';
import { toast } from 'sonner';

import { removedText } from '../model/loan-repair-text';
import { type LostLoansNoticeData, lostLoansText, moveLostTitle } from '../model/lost-loans-text';
import { useNoticePress } from './use-notice-press';

/** The rows the person was asked about, and the button that asked. */
interface Asked {
  readonly group: LostGroup;
  readonly button: Opener | null;
}

/** One notice with its press; null without a group. */
function useGroupNotice(group: LostGroup | undefined): LostLoansNoticeData | null {
  const [asked, setAsked] = useState<Asked | null>(null);
  // One press at a time, so a late answer is always of the last one.
  const moving = useRef(0);
  // Quiet when something changed meanwhile: the notice shows what is true now, or goes.
  const say = (result: LateLostRows) => {
    if (result.kind === 'written') toast(removedText(moving.current));
    else if (result.kind === 'unchecked') toast.error(PAGE_UNCHECKED_TEXT);
  };
  const { saving, press } = useNoticePress(useRemoveLostRows(say), say);
  if (group === undefined) {
    // The question went with its notice; it must not open by itself when the notice is back.
    if (asked !== null) setAsked(null);
    return null;
  }
  return {
    text: lostLoansText(group.rows.length, group.inBin),
    saving,
    question: asked === null ? null : moveLostTitle(asked.group.rows.length),
    onAsk: () => {
      setAsked({ group, button: captureOpener() });
    },
    onCancel: () => {
      setAsked(null);
    },
    onConfirm: () => {
      if (asked === null) return;
      setAsked(null);
      moving.current = asked.group.rows.length;
      press(asked.group, asked.button);
    },
  };
}

/**
 * Container for the notices about Installments whose Loan does not exist, of every Book (#663):
 * `gone` for good, or `inBin`. Both null while they load or when that fails.
 */
export function useLostLoansNotices() {
  const { data, isSuccess } = useLostLoans();
  const groups = isSuccess ? lostGroups(data) : [];
  return {
    gone: useGroupNotice(groups.find(({ inBin }) => !inBin)),
    inBin: useGroupNotice(groups.find(({ inBin }) => inBin)),
  };
}
