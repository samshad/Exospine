import { type Entry, type LoanId, type LoanUndo, sameMoneySide } from '@/domain';

import type { ReadClient } from '../client/db-client';
import { paymentLanded } from '../repositories/loan-actions-repository';
import { onBackupRestored } from './backup-restored';
import type { AfterWriteTools } from './read-then-write';

/** How often one payment is planned when its Loan keeps changing under it, for another reason than a payment of this page (here and below, Lend more and Borrow more count as payments); an Undo of deleted Entries counts every plan. */
export const MAX_PLANS = 5;

const MAX_ROWS = 200;

/**
 * The payments of one Loan: how many landed, and the newest rows, so that each counts once. A row
 * is its id and time: an Installment paid again after an Undo has the same id.
 */
interface Landed {
  count: number;
  readonly rows: Set<string>;
}

/** Per open database and Loan: the payments of this page known to have landed; a Restore forgets them. */
const landed = new WeakMap<ReadClient, Map<LoanId, Landed>>();
onBackupRestored((client) => landed.delete(client));

/** How many payments of this page are known to have landed on the Loan. Ask it before a payment is first planned. */
export const landedPayments = (client: ReadClient, loanId: LoanId): number =>
  landed.get(client)?.get(loanId)?.count ?? 0;

function noteLanded(client: ReadClient, loanId: LoanId, { created }: LoanUndo): void {
  const loans = landed.get(client) ?? new Map<LoanId, Landed>();
  landed.set(client, loans);
  const loan = loans.get(loanId) ?? { count: 0, rows: new Set<string>() };
  loans.set(loanId, loan);
  for (const { id, updatedAt } of created) {
    const row = `${id}@${String(updatedAt)}`;
    if (loan.rows.has(row)) continue;
    loan.count += 1;
    loan.rows.add(row);
    const [oldest] = loan.rows;
    if (loan.rows.size > MAX_ROWS && oldest !== undefined) loan.rows.delete(oldest);
  }
}

/** The rows a plan of a payment creates: none when it is refused or has nothing to write. */
interface PlannedRows {
  readonly created: readonly Entry[];
}

/** What the payment was when it was pressed. */
interface FirstPlan extends PlannedRows {
  readonly loanId: LoanId;
  /** `landedPayments` right before its first plan. */
  readonly landedBefore: number;
  /** `paidMarker` of the plan that made these rows, for a payment of an Installment. */
  readonly paidMarker?: string | undefined;
}

/**
 * The amount a person said means the same money only in the same currency and on the same side. A
 * Respread makes waiting rows and says no amount, so it follows the Loan.
 */
const sameMoney = ({ created: [first] }: PlannedRows, { created: [next] }: PlannedRows): boolean =>
  first === undefined ||
  next === undefined ||
  first.status === 'scheduled' ||
  sameMoneySide(first, next);

/**
 * After the write of a Forgive or a Respread: null when it landed. Else it was held back, and this is its plan
 * from fresh reads, which also tells whether the Loan is gone. `not-recorded`: it must not be
 * written any more, because the person was told that it could not be checked and may have recorded
 * it again, because it was planned `MAX_PLANS` times, or because the Loan has another currency or
 * side than in `first`, the first plan of the press. Each other payment of this page that landed
 * since then held it back once at most, so it gives one plan more. `onLanded` runs when it landed.
 */
export async function planActionIfNotLanded<Plan extends PlannedRows>(
  client: ReadClient,
  undo: LoanUndo,
  first: FirstPlan,
  { again, notWritten, saidUnchecked, plans }: Omit<AfterWriteTools<unknown>, 'write'>,
  plan: () => Promise<Plan>,
  didLand: typeof paymentLanded = paymentLanded,
  onLanded?: () => void,
): Promise<Plan | 'not-recorded' | null> {
  if (await again(() => didLand(client, undo))) {
    onLanded?.();
    return null;
  }
  notWritten();
  // A Restore since the press starts the count again, so the difference can be below zero.
  const heldBackByOwn = Math.max(0, landedPayments(client, first.loanId) - first.landedBefore);
  if (saidUnchecked() || plans() - heldBackByOwn >= MAX_PLANS) return 'not-recorded';
  const next = await again(plan);
  // The reads of the plan may have failed three times too.
  return saidUnchecked() || !sameMoney(first, next) ? 'not-recorded' : next;
}

/** The check of a payment whose plan writes the marker `paidMarker` (`paymentLanded`). */
export const landedAs =
  (paidMarker: string | undefined): typeof paymentLanded =>
  (client, undo) =>
    paymentLanded(client, undo, paidMarker);

/** `didLand` is given for a payment and for a stored row that was changed. The same for a payment, Lend more and Borrow more: each gives the others on its Loan one plan more. */
export const planIfNotLanded = <Plan extends PlannedRows>(
  client: ReadClient,
  undo: LoanUndo,
  first: FirstPlan,
  tools: Omit<AfterWriteTools<unknown>, 'write'>,
  plan: () => Promise<Plan>,
  didLand?: typeof paymentLanded,
): Promise<Plan | 'not-recorded' | null> =>
  planActionIfNotLanded(client, undo, first, tools, plan, didLand, () => {
    noteLanded(client, first.loanId, undo);
  });
