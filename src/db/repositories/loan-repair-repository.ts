import {
  type DoubledChoice,
  doubledChoice,
  type EntryId,
  type LoanId,
  type LoanTerms,
  nextStamp,
  parseEntryId,
  type SetOption,
  type UtcMillis,
  utcMillis,
} from '@/domain';

import type { ReadClient, Statement } from '../client/db-client';
import { gated, groupBegun, guardedGroupStatements } from './guarded-delete-statements';
import { isCount, isRecord } from '@/shared/lib/json-guards';
import { listLoanFaults } from './loan-faults-repository';
import { holds, loanStandsAs, sameStamps, type StampedEntry } from './loan-guards';
import { type LoanEditBasis, readLoanEdit } from './loan-save-repository';
import { binItemMarker } from './recently-deleted-statements';
import { planUndoGroup } from './recently-deleted-undo-group';
import { LoanRowUndoError } from './recently-deleted-undo-loans';
import { entriesDeleteBundle } from './selection-rows';
import { type SqlFragment, updateRowStatement, wherePart } from './sql-fragment';

/** The way out of a doubled Loan that the person saw and pressed. */
export interface RepairLoanInput {
  readonly loanId: LoanId;
  readonly seen: SetOption;
}

/** What the Undo of a repair rests on, known before the write: never read after it. */
export interface LoanRepairUndo {
  readonly loanId: LoanId;
  /** The rows that went, as one group in Recently Deleted. */
  readonly groupId: string;
  /** Those rows, each with the id of the marker that is written when it leaves Recently Deleted. */
  readonly rowsGone: readonly { readonly id: EntryId; readonly leftBin: string }[];
  /** The terms to put back; null when the repair does not write the Loan. */
  readonly oldTerms: LoanTerms | null;
  /** Every Entry left on the Loan, with its stamp; their number is the number of its rows. */
  readonly rowsLeft: readonly StampedEntry[];
  /** The Loan's stamp after the repair. */
  readonly loanUpdatedAt: UtcMillis;
}

/** `changed`: not what the person saw any more. `nothing-to-mend`: the Loan is not doubled now. */
export type LoanRepairRefusal = 'changed' | 'nothing-to-mend';

export type LoanRepairPlan =
  | {
      readonly kind: 'write';
      readonly statements: readonly Statement[];
      readonly undo: LoanRepairUndo;
      /** Holds for good once the batch was written. */
      readonly landed: ReturnType<typeof groupBegun>;
    }
  | { readonly kind: LoanRepairRefusal };

interface LoanRepairRead {
  readonly basis: LoanEditBasis;
  readonly choice: DoubledChoice;
}

/**
 * A doubled Loan and the ways out of it, as stored now; null when it is not doubled. The guard in
 * `basis` is read first. A Loan with no Principal row has no Start date to check new terms with,
 * so it has no way out.
 */
export async function readLoanRepair(
  client: ReadClient,
  loanId: LoanId,
): Promise<LoanRepairRead | null> {
  const basis = await readLoanEdit(client, loanId);
  const [found] = await listLoanFaults(client, loanId);
  if (basis === null || found?.fault.kind !== 'doubled') return null;
  const { sums, startRow } = basis.read;
  const choice: DoubledChoice =
    startRow === null
      ? { kind: 'none', options: [] }
      : doubledChoice(found.fault, sums, startRow.occurredOn, basis.lists);
  return { basis, choice };
}

const sameTerms = (a: LoanTerms | null, b: LoanTerms | null): boolean =>
  a?.installmentCount === b?.installmentCount && a?.firstDueDate === b?.firstDueDate;

/** The same rows stay and go, each with the same stamp, and the Loan gets the same terms. */
export const sameOption = (a: SetOption, b: SetOption): boolean =>
  sameStamps(a.stays.rows, b.stays.rows) &&
  sameStamps(a.goes.rows, b.goes.rows) &&
  sameTerms(a.terms, b.terms);

/** Whether the group of an earlier try is in Recently Deleted: it was written, so write nothing. */
export const repairInBin = (client: ReadClient, groupId: string): Promise<boolean> =>
  holds(client, {
    sql: 'EXISTS (SELECT 1 FROM recently_deleted WHERE group_id = ?)',
    params: [groupId],
  });

/**
 * The rows of a `{id: stamp}` map as read (`GuardRead.stamps`), in the stored order; null when the
 * text or any one pair cannot be read. A pair is never dropped: the Undo's guard would be short.
 */
export function parseStampMap(json: string): readonly StampedEntry[] | null {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return null;
  }
  if (!isRecord(raw)) return null;
  const rows = Object.entries(raw).map(([text, at]) => {
    const id = parseEntryId(text);
    return id.ok && isCount(at) && Number.isSafeInteger(at)
      ? { id: id.value, updatedAt: utcMillis(at) }
      : null;
  });
  return rows.every((row) => row !== null) ? rows : null;
}

const termsStatement = (loanId: LoanId, terms: LoanTerms, now: UtcMillis): Statement =>
  updateRowStatement(
    'loans',
    ['installment_count', 'first_due_date'],
    [terms.installmentCount, terms.firstDueDate],
    loanId,
    now,
  );

/**
 * The repair of a doubled Loan: one set of Installments goes to Recently Deleted as the group
 * `groupId`, and the Loan's terms follow the set that stays, when they do not fit it already. It
 * is worked out again from what is stored, and planned only when that is what the person saw.
 *
 * One batch, all or nothing: the first marker needs the Loan and all its Entries as read, the rest
 * needs that marker and the stamp of its own row. No Posted row and no row that stays is written.
 * The marker outlives a restore, so a press after one needs a new `groupId`: a used one is `changed`.
 */
export async function planLoanRepair(
  client: ReadClient,
  { loanId, seen }: RepairLoanInput,
  groupId: string,
  now: UtcMillis,
): Promise<LoanRepairPlan> {
  const read = await readLoanRepair(client, loanId);
  if (read === null) return { kind: 'nothing-to-mend' };
  const { asRead, read: stored } = read.basis;
  const option = read.choice.options.find((one) => sameOption(one, seen));
  const stamped = parseStampMap(asRead.stamps);
  if (option === undefined || stamped === null) return { kind: 'changed' };
  const { goes, terms } = option;
  const gone = new Set<string>(goes.rows.map((row) => row.id));
  const rowsLeft = stamped.filter((row) => !gone.has(row.id));
  // After every row that stays, also when the device clock is behind: a waiting row stamped after
  // the delete reads as a plan made since, and the Undo is refused (`otherPlanRows`); a payment
  // made at the time of the delete would count as the one that paid (`installmentWasPaid`).
  const deletedAt = utcMillis(Math.max(now, ...rowsLeft.map((row) => row.updatedAt + 1)));
  const bundle = await entriesDeleteBundle(client, goes.rows, deletedAt, groupId);
  const landed = groupBegun(bundle);
  if (await holds(client, landed)) return { kind: 'changed' };
  const statements = guardedGroupStatements(bundle, asRead.unchanged, deletedAt);
  if (terms !== null) {
    statements.push(
      gated(
        termsStatement(loanId, terms, now),
        wherePart(landed, { sql: '? = updated_at', params: [asRead.updatedAt] }),
      ),
    );
  }
  const { installmentCount, firstDueDate } = stored.sums.loan;
  return {
    kind: 'write',
    statements,
    landed,
    undo: {
      loanId,
      groupId,
      rowsGone: bundle.items.map((item) => ({
        id: item.itemId as EntryId,
        leftBin: binItemMarker(item, now).id,
      })),
      oldTerms: terms === null ? null : { installmentCount, firstDueDate },
      rowsLeft,
      loanUpdatedAt: terms === null ? asRead.updatedAt : nextStamp(now, asRead.updatedAt),
    },
  };
}

/**
 * Where the Undo of a repair stands. `undone`: the rows and the terms are back. `waiting`: nothing
 * changed since the repair, so it can still be undone. `changed`: the Loan or the removed rows are
 * not as the repair left them, so they stay as they are.
 */
export type LoanRepairUndoState = 'undone' | 'waiting' | 'changed';

export type LoanRepairUndoPlan =
  | { readonly kind: 'write'; readonly statements: readonly Statement[] }
  | { readonly kind: Exclude<LoanRepairUndoState, 'waiting'> };

/** All is as the repair left it, from what was known before its write: never read after it. */
const asRepaired = ({
  loanId,
  groupId,
  rowsGone,
  rowsLeft,
  loanUpdatedAt,
}: LoanRepairUndo): SqlFragment =>
  wherePart(loanStandsAs(loanId, loanUpdatedAt, rowsLeft), {
    sql: '(SELECT COUNT(*) FROM recently_deleted WHERE group_id = ?) = ?',
    params: [groupId, rowsGone.length],
  });

/** Every removed row left Recently Deleted and is on the Loan, which has its old terms. */
const isUndone = ({ loanId, rowsGone, oldTerms }: LoanRepairUndo): SqlFragment =>
  wherePart(
    {
      sql: `(SELECT COUNT(*) FROM json_each(?) k CROSS JOIN delete_markers m ON m.id = k.key
        CROSS JOIN entries e ON e.id = k.value AND e.loan_id = ?) = ?`,
      params: [
        JSON.stringify(Object.fromEntries(rowsGone.map(({ id, leftBin }) => [leftBin, id]))),
        loanId,
        rowsGone.length,
      ],
    },
    oldTerms && {
      sql: 'EXISTS (SELECT 1 FROM loans WHERE id = ? AND installment_count IS ? AND first_due_date IS ?)',
      params: [loanId, oldTerms.installmentCount, oldTerms.firstDueDate],
    },
  );

/** Ask it before an Undo, and after its write or a lost answer. */
export async function loanRepairUndoState(
  client: ReadClient,
  undo: LoanRepairUndo,
): Promise<LoanRepairUndoState> {
  if (await holds(client, isUndone(undo))) return 'undone';
  return (await holds(client, asRepaired(undo))) ? 'waiting' : 'changed';
}

/**
 * The Undo of a repair, one batch, all or nothing: the removed rows come back and the Loan gets its
 * old terms, only while all is as the repair left it. The guard is checked again when it is written.
 */
export async function planLoanRepairUndo(
  client: ReadClient,
  undo: LoanRepairUndo,
  now: UtcMillis,
): Promise<LoanRepairUndoPlan> {
  const state = await loanRepairUndoState(client, undo);
  if (state !== 'waiting') return { kind: state };
  const { loanId, groupId, oldTerms } = undo;
  try {
    const { statements } = await planUndoGroup(client, groupId, now, {
      guard: asRepaired(undo),
      statements: oldTerms === null ? [] : [termsStatement(loanId, oldTerms, now)],
    });
    return { kind: 'write', statements };
  } catch (error) {
    if (error instanceof LoanRowUndoError) return { kind: 'changed' };
    throw error;
  }
}
