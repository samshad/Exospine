import type { Direction } from '../entries/entry-facts';
import type { ResolutionBlock } from './resolution-block';
import type { ResolveAction } from './resolution';
import type { ResolutionUndo } from './resolution-undo';

/** The blocks a person can see a reason for; a Closed Account hides the actions instead. */
export type ShownBlock = Exclude<ResolutionBlock, 'account-closed'>;

export const BLOCK_REASON_TEXT: Readonly<Record<ShownBlock, string>> = {
  'balance-correction': "A balance correction can't be scheduled.",
  'tax-payment': "A tax payment or refund can't be scheduled.",
  'book-archived': 'Its book is archived.',
  'loan-row': "This loan entry can't be scheduled.",
  'category-archived': 'Its category is archived.',
  'subcategory-archived': 'Its subcategory is archived.',
};

export const BLOCK_MARKER_TEXT: Readonly<Record<ShownBlock, string>> = {
  'balance-correction': "Can't be paid",
  'tax-payment': "Can't be paid",
  'book-archived': 'Archived book',
  'loan-row': "Can't be paid",
  'category-archived': 'Archived category',
  'subcategory-archived': 'Archived subcategory',
};

/** The label of the action that receives an inflow, and of Skip, wherever a waiting row offers them. */
export const RECEIVE_TEXT = 'Receive';
export const SKIP_TEXT = 'Skip';

export type UndoRefusal = 'changed' | 'account-closed' | 'next-has-links';

const UNDO_REFUSED: Readonly<Record<UndoRefusal, string>> = {
  changed: "Couldn't undo. It changed since.",
  'account-closed': "Couldn't undo. Its account is closed.",
  'next-has-links': "Couldn't undo. The next one has attachments or needs attention.",
};

/** The toast after a row is paid, received or skipped. */
export function resolvedText(action: ResolveAction, direction: Direction): string {
  if (action === 'skip') return 'Skipped.';
  return direction === 'inflow' ? 'Marked received.' : 'Marked paid.';
}

/** What a Skip that was not saved says; the reason follows it. */
export const SKIP_FAILED_TEXT = "Couldn't skip.";

/** Said when a Mark paid, Skip or Undo was sent but could not be checked; the second for several bills. */
export const RESOLUTION_UNCHECKED_TEXT =
  "Couldn't check if this was saved. Look at this entry before you do it again.";
export const BATCH_UNCHECKED_TEXT =
  "Couldn't check if this was saved. Look at your bills before you do it again.";

/** "Couldn't pay. Its book is archived." */
export function refusedText(action: ResolveAction, block: ShownBlock): string {
  const lead = action === 'pay' ? "Couldn't pay." : SKIP_FAILED_TEXT;
  return `${lead} ${BLOCK_REASON_TEXT[block]}`;
}

export function alreadySettledText(status: 'posted' | 'skipped'): string {
  return status === 'posted' ? 'Already paid.' : 'Already skipped.';
}

export function undoRefusedText(reason: UndoRefusal): string {
  return UNDO_REFUSED[reason];
}

/** What a failed Undo of a pay or skip says (O8). */
export const undoStaysText = (action: ResolveAction): string =>
  `Couldn't undo. It stays ${action === 'skip' ? 'skipped' : 'paid'}.`;

/** The verb of a payment of `count` rows: only a single inflow is received. */
export const payVerb = (count: number, direction: Direction | undefined) =>
  count === 1 && direction === 'inflow' ? ('receive' as const) : ('mark-paid' as const);

/** What a payment of `count` rows says when it failed and nothing was changed (Q4). */
export function payFailedText(count: number, direction: Direction): string {
  const one = payVerb(count, direction) === 'receive' ? 'it received' : 'it paid';
  return `Couldn't mark ${count > 1 ? 'them paid' : one}. Nothing was changed.`;
}

/** What the write left behind: nothing new, a row settled meanwhile, or a resolution to announce. */
export type ResolutionOutcome =
  | { kind: 'gone' }
  | { kind: 'settled'; text: string }
  | { kind: 'done'; text: string; failedText: string; undo: ResolutionUndo };

export function resolutionOutcome(
  action: ResolveAction,
  direction: Direction,
  result: {
    undo: readonly ResolutionUndo[];
    settled: readonly Parameters<typeof alreadySettledText>[0][];
  },
): ResolutionOutcome {
  const [settled] = result.settled;
  // Settled elsewhere meanwhile: nothing was written (story 47).
  if (settled !== undefined) return { kind: 'settled', text: alreadySettledText(settled) };
  const [undo] = result.undo;
  // Neither written nor settled: the row was deleted since, so there is nothing to announce.
  if (undo === undefined) return { kind: 'gone' };
  return {
    kind: 'done',
    text: resolvedText(action, direction),
    failedText: undoStaysText(action),
    undo,
  };
}
