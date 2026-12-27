import { countedLabel } from '@/domain';

import { INSTALLMENTS } from './loan-repair-text';

export const MOVE_LOST_TEXT = 'Move to Recently Deleted';
export const MOVE_LOST_WARNING = "You can't undo this from here.";

/** One notice on Overview about Installments whose Loan does not exist. */
export interface LostLoansNoticeData {
  readonly text: string;
  /** Also while the Save Tracker keeps the write. */
  readonly saving: boolean;
  /** The title of the open confirm dialog; null while it is closed. */
  readonly question: string | null;
  readonly onAsk: () => void;
  readonly onCancel: () => void;
  readonly onConfirm: () => void;
}

/** The title of the confirm dialog. */
export const moveLostTitle = (count: number): string =>
  `Move ${countedLabel(count, INSTALLMENTS)} to Recently Deleted?`;

/** What the notice says; `inBin`: the Loans are in Recently Deleted, else they are gone. */
export function lostLoansText(count: number, inBin: boolean): string {
  const one = count === 1;
  const belong = `${countedLabel(count, INSTALLMENTS)} ${one ? 'belongs' : 'belong'}`;
  const unpaid = `${one ? 'It' : 'They'} can't be paid.`;
  if (!inBin) return `${belong} to a loan that no longer exists. ${unpaid}`;
  const first = `move ${one ? 'it' : 'these'} first, then restore the loan.`;
  return `${belong} to a loan in Recently Deleted. ${unpaid} If you want the loan back, ${first}`;
}
