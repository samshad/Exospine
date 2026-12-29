import {
  type AccountId,
  type CategoryId,
  type CivilDate,
  type Entry,
  type EntryId,
  err,
  installmentPaid,
  type Loan,
  type LoanId,
  type LoanRowDraft,
  type LoanUndo,
  ok,
  planForgive,
  planMore,
  planPayment,
  planRespreadFor,
  removingPaid,
  respreadChangesNothing,
  type TotalAmount,
  waitingOf,
} from '@/domain';

import type { ReadClient } from '../client/db-client';
import {
  type LoanAction,
  type LoanActionEnv,
  type LoanContext,
  runAction,
  type SeenLoan,
} from './loan-action-core';
import { stillThere, withFirstCategory } from './loan-category-statements';
import { categoryExists, holds } from './loan-guards';
import { draftEntry, installmentEntry } from './loan-statements';

export {
  type LoanActionDone,
  type LoanActionEnv,
  type LoanActionOutcome,
  type LoanActionRefusal,
  NOTHING_WRITTEN,
  readWaitingEntries,
} from './loan-action-core';

/** What a plan reads of the Loan: itself, what is left and its waiting Installments. */
const basisOf = ({ loan, remaining }: LoanContext['current'], waiting: LoanContext['waiting']) => ({
  loan,
  remaining,
  waiting: waitingOf(waiting),
});

/** The one Posted row an action writes, as a list for `created`. */
const rowOf = (loan: Loan, draft: LoanRowDraft, env: LoanActionEnv) => [
  draftEntry(loan, draft, env.nextId(), env.now),
];

export interface PayLoanInput extends SeenLoan {
  readonly amount: number;
  /** The interest and fees inside the amount; left out or zero: none. */
  readonly interest?: number;
  /** The interest Category chosen with this payment, for a Loan that has none yet. */
  readonly interestCategoryId?: CategoryId | null;
  readonly date: CivilDate;
  /** The device's today: the paid date may not be after it. */
  readonly today: CivilDate;
  /** Null: No account. */
  readonly accountId: AccountId | null;
  /**
   * The waiting Installment this pays; null for the soonest one that waits at the write (Record
   * payment opened while none did). None waiting: the payment is recorded unattached.
   */
  readonly paying: EntryId | null;
  /**
   * true: pay only that Installment, writing nothing once it is paid (Scheduled, Auto-pay).
   * Omitted: Record payment, where a named Installment already paid gives way to the soonest one
   * still waiting (none left: the payment is recorded unattached).
   */
  readonly exact?: boolean;
  /**
   * With `exact`: pay it only while it still is `amount`, its `interest` included, and due on
   * `dueOn`, the day it was read with (Auto-pay, where no person said an amount or a day). Changed
   * meanwhile, nothing is written and it stays waiting.
   */
  readonly onlyAsRead?: { readonly dueOn: CivilDate };
}

/**
 * Collect or Pay (stories 82 to 84): one Posted payment row; the paid Installment goes, and the
 * other waiting ones take the shortfall or are trimmed, or all go when the Loan settles. The first
 * interest of a Loan with no interest Category gives it the chosen one in the same write.
 */
export const payLoan: LoanAction<PayLoanInput> = async (client, input, env) => {
  const chosen = await stillThere(client, input.interestCategoryId);
  return runAction(
    client,
    input,
    env,
    ({ current, waiting, accounts }) => {
      const paying = installmentPaid(waitingOf(waiting), input.paying);
      const plan = planPayment({
        ...basisOf(current, waiting),
        accounts,
        amount: input.amount,
        interest: input.interest,
        interestCategoryId: chosen,
        date: input.date,
        today: input.today,
        accountId: input.accountId,
        paying,
        startDate: current.startDate,
      });
      if (!plan.ok) return plan;
      const { row, changes, settles } = plan.value;
      return ok({
        created: rowOf(current.loan, row, env),
        changes: removingPaid(changes, paying),
        settles,
        paying,
        ofInstallment: true,
        // With interest on a Loan with no interest Category, the row has the chosen one.
        ...withFirstCategory(current.loan, row, null, env.now),
      });
    },
    input.exact === true && input.paying !== null
      ? {
          id: input.paying,
          asRead: input.onlyAsRead
            ? { amount: input.amount, interest: input.interest ?? 0, ...input.onlyAsRead }
            : null,
        }
      : null,
  );
};

/**
 * After a payment's write: true when its row was written, false when the Loan or one of its
 * Entries changed meanwhile and the SQL guard held the payment back. Another payment of the same
 * Installment has the same id, so it asks for the row made at this time, or for a Delete Marker at
 * or after it: a row removed since counts as written. `created` holds the rows as first written.
 *
 * `paid` is the planned payment row. Another payment can have its time too (a slow clock), so the
 * stored row must hold its amount and interest, or have been edited since.
 */
export async function paymentLanded(
  client: ReadClient,
  { created }: Pick<LoanUndo, 'created'>,
  paid?: Pick<Entry, 'amount' | 'loanInterestAmount'>,
): Promise<boolean> {
  const [first] = created;
  if (first === undefined) return false;
  const { id, updatedAt } = first;
  const asPlanned =
    paid === undefined
      ? { sql: '', params: [] }
      : {
          sql: ' AND ((? = amount AND loan_interest_amount IS ?) OR updated_at > ?)',
          params: [paid.amount, paid.loanInterestAmount, updatedAt],
        };
  const rows = await client.query<{ n: number }>(
    `SELECT EXISTS (SELECT 1 FROM entries WHERE id = ? AND created_at = ?${asPlanned.sql})
      OR EXISTS (SELECT 1 FROM delete_markers WHERE table_name = 'entries' AND row_id = ? AND deleted_at >= ?) AS n`,
    [id, updatedAt, ...asPlanned.params, id, updatedAt],
  );
  return rows[0]?.n === 1;
}

export interface LendMoreInput extends SeenLoan {
  readonly amount: number;
  readonly date: CivilDate;
  readonly accountId: AccountId | null;
}

/** Borrow or lend more (story 85): one more Principal row on a Flexible Loan. */
export const lendMore: LoanAction<LendMoreInput> = (client, input, env) =>
  runAction(client, input, env, ({ current, accounts }) => {
    const row = planMore({
      accounts,
      loan: current.loan,
      started: current.started,
      amount: input.amount,
      date: input.date,
      accountId: input.accountId,
      startDate: current.startDate,
    });
    if (!row.ok) return row;
    return ok({
      created: rowOf(current.loan, row.value, env),
      changes: [],
      settles: false,
      paying: null,
    });
  });

export interface ForgiveLoanInput extends SeenLoan {
  readonly date: CivilDate;
  /** The counted Category (Q3); null does not count the forgiven amount. */
  readonly categoryId: CategoryId | null;
  /** What was left on the dialog: nothing is forgiven when it is another amount by now. */
  readonly left: TotalAmount;
}

/** Forgive what is left (stories 86, 87): one Forgiveness row; every waiting Installment goes; the Loan settles. */
export const forgiveLoan: LoanAction<ForgiveLoanInput> = async (client, input, env) => {
  const { date, categoryId, left } = input;
  const needs = categoryId === null ? null : categoryExists(categoryId);
  const categoryGone = needs !== null && !(await holds(client, needs));
  return runAction(client, input, env, ({ current, waiting }) => {
    const basis = basisOf(current, waiting);
    const plan = planForgive({ ...basis, date, categoryId, categoryGone, left });
    return plan.ok
      ? ok({
          created: rowOf(current.loan, plan.value.row, env),
          changes: plan.value.changes,
          settles: true,
          paying: null,
          needs,
        })
      : plan;
  });
};

export interface RespreadLoanInput {
  readonly loanId: LoanId;
  /** Where the new set starts; the soonest waiting due date, else the plan's next one. */
  readonly firstOn?: CivilDate;
}

/**
 * Respread (story 90): the waiting Installments are replaced by an even set over what is left,
 * as many as wait now (when none does, the Loan's count less the payments made), on the Loan's
 * interval. When the new rows would be the old ones again in every field, nothing is written:
 * `already-respread`. It says no amount, so it follows a Loan that changed (`seen` is null).
 */
export const respreadLoan: LoanAction<RespreadLoanInput> = (client, input, env) =>
  runAction(client, { loanId: input.loanId, seen: null }, env, ({ current, waiting }) => {
    const plan = planRespreadFor(current, waitingOf(waiting), input.firstOn);
    if (!plan.ok) return plan;
    const created = plan.value.created.map((row) =>
      installmentEntry(current.loan, env.nextId(), row, env.now),
    );
    if (respreadChangesNothing(created, waiting)) return err('already-respread');
    return ok({
      created,
      changes: plan.value.changes,
      settles: false,
      paying: null,
    });
  });
