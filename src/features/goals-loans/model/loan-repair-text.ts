import {
  type CivilDate,
  countedLabel,
  type DoubledChoice,
  dueDateOf,
  formatCivilDate,
  type InstallmentSet,
  monthDay,
  type SetOption,
  type TotalAmount,
} from '@/domain';

import { INSTALLMENTS_TEXT } from './loan-text';

export const INSTALLMENTS = { singular: 'Installment', plural: INSTALLMENTS_TEXT } as const;
const PAYMENTS = { singular: 'payment', plural: 'payments' } as const;

const WHICH_TEXT = 'Which Installments are right?';
export const REMOVE_OTHERS_TEXT = 'Remove the other Installments';
export const LOAN_CHANGED_TEXT = 'This loan changed. Nothing was removed. Look at it again.';
export const REPAIR_UNDO_CHANGED_TEXT =
  "Couldn't undo, because the loan changed. The Installments are in Recently Deleted.";

/** The toast of a written press. */
export const removedText = (count: number): string =>
  `${countedLabel(count, INSTALLMENTS)} moved to Recently Deleted.`;

/** One way out of a doubled Loan, as the notice shows it. */
export interface LoanRepairWay {
  /** What the press writes; the texts are made from its rows. */
  readonly option: SetOption;
  /** The set that stays. */
  readonly label: string;
  /** What to know before the press. */
  readonly lines: readonly string[];
}

/** The ways out; with a `question`, a person picks one first. */
export interface LoanRepairText {
  readonly question: string | null;
  readonly ways: readonly LoanRepairWay[];
}

/** "Jan 10 to Apr 10, 2027"; the year stands twice only when it changes, one day only once. */
function dateSpan(from: CivilDate, to: CivilDate): string {
  if (from === to) return formatCivilDate(to);
  const sameYear = from.slice(0, 4) === to.slice(0, 4);
  return `${sameYear ? monthDay(from) : formatCivilDate(from)} to ${formatCivilDate(to)}`;
}

/** "4 Installments of $300.00, Jan 10 to Apr 10, 2027"; uneven ones give their total. */
function setText({ rows, total }: InstallmentSet, money: (amount: TotalAmount) => string): string {
  const counted = countedLabel(rows.length, INSTALLMENTS);
  const [first] = rows;
  const last = rows.at(-1);
  if (first === undefined || last === undefined) return counted;
  const even = rows.every((row) => row.amount === first.amount);
  const sum = even ? ` of ${money(first.amount)}` : `, ${money(total)} in total`;
  return `${counted}${sum}, ${dateSpan(dueDateOf(first), dueDateOf(last))}`;
}

/**
 * What the notice says about the ways out of a doubled Loan. Null when there is none, and when two
 * read the same: nobody can choose between those.
 */
export function loanRepairText(
  choice: DoubledChoice,
  count: number | null,
  money: (amount: TotalAmount) => string,
): LoanRepairText | null {
  const { kind, options } = choice;
  const ways = options.map((option) => {
    const { stays, goes, terms } = option;
    const label = setText(stays, money);
    const lines: string[] = [];
    if (kind !== 'two') {
      lines.push(`${stays.rows.length === 1 ? 'This stays' : 'These stay'}: ${label}`);
      const removed = goes.rows.length === 1 ? 'This is removed' : 'These are removed';
      lines.push(`${removed}: ${setText(goes, money)}`);
    }
    if (kind === 'only') {
      const sum = money(goes.total);
      lines.push(
        goes.rows.length === 1
          ? `This adds up to ${sum}, so it can't stay.`
          : `These add up to ${sum}, so they can't stay.`,
      );
    }
    const after = terms?.installmentCount ?? count;
    if (after !== null && after !== count) {
      lines.push(`The loan will then have ${countedLabel(after, PAYMENTS)}.`);
    }
    return { option, label, lines };
  });
  if (new Set(ways.map((way) => way.label)).size < ways.length || ways.length === 0) return null;
  return { question: kind === 'two' ? WHICH_TEXT : null, ways };
}
