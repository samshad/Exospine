import type { Entry, LostLoan, UtcMillis } from '@/domain';

import type { ReadClient, Statement } from '../client/db-client';
import { groupBegun, guardedGroupStatements } from './guarded-delete-statements';
import { listLostLoans } from './loan-faults-repository';
import { allLoansGone, asRead, holds, sameStamps } from './loan-guards';
import type { LoanRepairRefusal } from './loan-repair-repository';
import { entriesDeleteBundle } from './selection-rows';
import { wherePart } from './sql-fragment';

/** The waiting Installments without a Loan that go in one press. */
export interface LostGroup {
  /** Their Loans are still in Recently Deleted; false when the Loans are gone for good. */
  readonly inBin: boolean;
  readonly rows: readonly Entry[];
}

/** The same rows of the same group, each with the same stamp. */
export const sameGroup = (a: LostGroup, b: LostGroup): boolean =>
  a.inBin === b.inBin && sameStamps(a.rows, b.rows);

/** The rows went as this group in Recently Deleted. */
export interface LostRowsFacts {
  readonly groupId: string;
}

export type LostRowsPlan =
  | {
      readonly kind: 'write';
      readonly statements: readonly Statement[];
      /** Holds for good once the batch was written. */
      readonly landed: ReturnType<typeof groupBegun>;
      readonly facts: LostRowsFacts;
    }
  | { readonly kind: LoanRepairRefusal };

/** The lost Loans as the person sees them: gone for good first, then in Recently Deleted. */
export const lostGroups = (lost: readonly LostLoan[]): LostGroup[] =>
  [false, true].flatMap((inBin) => {
    const rows = lost.filter((loan) => loan.inBin === inBin).flatMap((loan) => loan.rows);
    return rows.length === 0 ? [] : [{ inBin, rows }];
  });

/**
 * The rows of one group go to Recently Deleted as the group `groupId`. They are read again, and
 * planned only when they are the ones the person saw.
 *
 * One batch, all or nothing: the first marker needs every row as read and no Loan stored for any
 * of them, the rest needs that marker and the stamp of its own row. The marker outlives a restore,
 * so a press after one needs a new `groupId`: a used one is `changed`.
 */
export async function planLostRowsRemoval(
  client: ReadClient,
  seen: LostGroup,
  groupId: string,
  now: UtcMillis,
): Promise<LostRowsPlan> {
  const lost = await listLostLoans(client);
  const loans = lost.filter((loan) => loan.inBin === seen.inBin);
  const rows = loans.flatMap((loan) => loan.rows);
  if (lost.length === 0) return { kind: 'nothing-to-mend' };
  if (rows.length === 0 || !sameStamps(rows, seen.rows)) return { kind: 'changed' };
  const bundle = await entriesDeleteBundle(client, rows, now, groupId);
  const landed = groupBegun(bundle);
  if (await holds(client, landed)) return { kind: 'changed' };
  const guard = wherePart(asRead(rows), allLoansGone(loans.map((loan) => loan.loanId)));
  const statements = guardedGroupStatements(bundle, guard, now);
  return { kind: 'write', statements, landed, facts: { groupId } };
}
