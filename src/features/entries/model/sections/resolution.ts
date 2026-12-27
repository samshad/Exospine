import { type Direction, type Entry, mayHaveSchedule, SCHEDULE_FIELDS } from '@/domain';

import type { SectionModel, SectionQuestion } from './section-model';
import { moveText, ONLY_THIS_ONE_TEXT } from './schedule-texts';

/** What the resolution bar needs from the stored row: whether it waits and which way the money goes. */
export interface ResolutionSlice {
  waiting: boolean;
  direction: Direction;
}

export const WAITING_PAY_TEXT = 'Waiting to be paid';
export const WAITING_RECEIVE_TEXT = 'Waiting to be received';
export const MARK_PAID_TEXT = 'Mark paid';
export const AMOUNT_FROM_NOW_ON_TEXT = 'From now on';

/** "Use 12.50 for later ones too?" (Q9). */
export const amountTitle = (amountText: string): string => `Use ${amountText} for later ones too?`;

/**
 * The question Mark paid asks when a Repeating or Subscription row is paid with another amount:
 * the answer is true when the later ones take it too. "Only this one" has the focus (safe 0).
 */
export function amountQuestion(
  form: 'entry' | 'transfer',
  amountText: string,
): SectionQuestion<boolean> {
  return {
    title: amountTitle(amountText),
    text: moveText(form),
    choices: [
      { kind: 'answer', label: ONLY_THIS_ONE_TEXT, answer: false },
      { kind: 'answer', label: AMOUNT_FROM_NOW_ON_TEXT, answer: true },
    ],
    safe: 0,
  };
}

/**
 * The bar of a waiting Entry or Transfer: Mark paid / Receive and Skip (03 §2.3.2 row 16). It
 * holds no field; the editor's resolve flow does the work (ADR 0027).
 */
export const resolutionSection: SectionModel<ResolutionSlice, never, never> = {
  id: 'resolution',
  forms: 'both',
  slot: 'beforeFooter',
  row: 16,
  place: 0,
  fields: [],
  focusTarget: '#entry-resolution',
  start: (stored) => ({
    waiting: stored?.status === 'scheduled' && mayHaveSchedule(stored.kind),
    // A Transfer is paid from its From side whichever half was opened.
    direction: stored === null || stored.kind === 'transfer' ? 'outflow' : stored.direction,
  }),
  dirty: () => false,
  validate: () => ({}),
  patch: () => ({}),
};

/** The built rows with the schedule as stored: a Date edit is the paid date, not a reschedule (Q10). */
export function keepSchedule(rows: readonly Entry[], stored: readonly Entry[]): Entry[] {
  return rows.map((row) => {
    const saved = stored.find((one) => one.id === row.id);
    if (saved === undefined) return row;
    return { ...row, ...Object.fromEntries(SCHEDULE_FIELDS.map((field) => [field, saved[field]])) };
  });
}
