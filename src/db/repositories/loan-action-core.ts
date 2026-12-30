import {
  type Account,
  type CivilDate,
  dueDateOf,
  type Entry,
  type EntryId,
  type InstallmentChange,
  type Loan,
  type LoanActionRefusal,
  type LoanId,
  type LoanUndo,
  loanUndoOf,
  type MoneySide,
  paymentSide,
  type Result,
  sameMoneySide,
  type UtcMillis,
  utcMillis,
  err,
  ok,
} from '@/domain';

import type { ReadClient, Statement } from '../client/db-client';
import {
  holdsEdit,
  insertEntryWhenStatement,
  updateEntryEditorFieldsStatement,
} from './entries-repository';
import { ENTRY_SELECT, type EntryEditFields } from './entry-columns';
import { type EntryRow, rowToEntry } from './entry-row';
import { gated } from './guarded-delete-statements';
import {
  asRead,
  entryStandsAs,
  holds,
  installmentWasPaid,
  notDeletedSince,
  readUnchanged,
} from './loan-guards';
import { markerStands } from './marker-statements';
import { type ActionStamps, stampPayment } from './loan-payment-stamp';
import { installmentChangeStatements, WAITING_OF_LOAN } from './loan-statements';
import type { LoanWithAmounts } from './loan-totals-sql';
import { listAccounts } from './accounts-repository';
import { getLoan } from './loans-repository';
import { stillWaiting } from './schedule-statements';
import { type SqlFragment, wherePart } from './sql-fragment';

/**
 * The waiting Installments of a Loan as full rows, soonest first. `among`: the Loan's Entries as
 * `readUnchanged` gives them, to look these up by id instead of reading every Entry again.
 */
export async function readWaitingEntries(
  client: ReadClient,
  loanId: LoanId,
  among?: string,
): Promise<Entry[]> {
  const rows = await client.query<EntryRow>(
    `SELECT ${ENTRY_SELECT} FROM entries
     WHERE ${WAITING_OF_LOAN}${among === undefined ? '' : ' AND id IN (SELECT key FROM json_each(?))'}
     ORDER BY occurred_on, created_at, id`,
    among === undefined ? [loanId] : [loanId, among],
  );
  return rows.flatMap((row) => rowToEntry(row) ?? []);
}

/** What a Loan action needs besides the database: fresh ids, one group for its Delete Markers, the time. */
export interface LoanActionEnv {
  readonly nextId: () => EntryId;
  readonly groupId: string;
  readonly now: UtcMillis;
  /**
   * How a payment of an Installment is stamped. `after-source` (Auto-pay only): right after that
   * Installment, so every Device gives it the same time. `now`: every press.
   */
  readonly stamp: 'now' | 'after-source';
}

export type { LoanActionRefusal };

/** A planned action: its statements (one transaction), what Undo needs, and whether it settled the Loan. */
export interface LoanActionDone {
  readonly statements: Statement[];
  readonly undo: LoanUndo;
  readonly settles: boolean;
  /** The rows it creates, as written. */
  readonly created: readonly Entry[];
  /** For a payment of an Installment: the Delete Marker only this plan's write makes. */
  readonly paidMarker?: string | undefined;
  /**
   * With no statements, why it must not be said to be done. `gone`: nothing proves that its
   * Installment was paid. `loan-changed`: the Loan has another currency or side than was seen.
   */
  readonly notRecorded?: 'gone' | 'loan-changed';
}

export type LoanActionOutcome = Result<LoanActionDone, LoanActionRefusal>;

export interface Planned {
  /** Rows the action creates, as written. */
  readonly created: readonly Entry[];
  readonly changes: readonly InstallmentChange[];
  readonly settles: boolean;
  /**
   * The Installment a payment pays, which must still wait at the write; null for a payment on
   * none, a Forgive, a Respread and Lend more.
   */
  readonly paying: EntryId | null;
  /**
   * The first row is the payment of `paying` and takes its id from it (`paymentIdOf`). Left out
   * for an Entry linked by hand, which keeps its own.
   */
  readonly ofInstallment?: boolean;
  /** What else must hold at the write: the counted Category of a Forgive is there. */
  readonly needs?: SqlFragment | null;
  /** The first row is stored already, as read with the stamp `base`: only `fields` of it are written. */
  readonly edit?: { readonly base: UtcMillis; readonly fields: EntryEditFields };
  /** Statements of other tables, each ending in a WHERE clause, written under the guard of the first row. */
  readonly beside?: readonly Statement[];
  /** The same, written last: they may change the Loan, which the first row needs unchanged. */
  readonly after?: readonly Statement[];
}

/** What an action rests on: its Loan and waiting Installments as read, and the guard that both still stand. */
interface Basis {
  readonly loan: Loan;
  readonly waiting: ReadonlyMap<EntryId, Entry>;
  readonly unchanged: SqlFragment;
}

/** The waiting Installment a plan changes. A plan that names another row is a fault, never dropped in silence. */
function changedRow(
  { waiting }: Pick<Basis, 'waiting'>,
  { id }: Pick<InstallmentChange, 'id'>,
): Entry {
  const row = waiting.get(id);
  if (row === undefined) throw new Error('A Loan action changes a row that is not waiting');
  return row;
}

const planPrefix = (groupId: string): string => `loan-plan:${groupId}`;

/** Each change of a plan, written only while its Installment is as in `waiting`, and `also` holds. */
export const changesWhileAsRead = (
  loan: Loan,
  waiting: Basis['waiting'],
  changes: readonly InstallmentChange[],
  groupId: string,
  now: UtcMillis,
  also: SqlFragment | null = null,
  /** What a changed Installment is written with; a removed one's marker takes `now`. */
  changedAt: UtcMillis = now,
): Statement[] =>
  changes.flatMap((change) => {
    const asItWas = { sql: '? = updated_at', params: [changedRow({ waiting }, change).updatedAt] };
    const guard = wherePart(asItWas, also);
    const at = change.amount === null ? now : changedAt;
    return installmentChangeStatements(loan, [change], planPrefix(groupId), at).map((one) =>
      gated(one, guard),
    );
  });

/**
 * This very edit is stored: the row has the stamp it gives AND its values, because on a Device with
 * a slow clock another write can give the same stamp.
 */
function editLanded(entry: Entry, fields: EntryEditFields): SqlFragment {
  const values = holdsEdit(entry, fields);
  return {
    sql: `EXISTS (SELECT 1 FROM entries e WHERE e.id = ? AND ? = e.updated_at AND ${values.sql})`,
    params: [entry.id, entry.updatedAt, ...values.params],
  };
}

/**
 * The id of the marker that removing the paid Installment writes. `groupId` is new for each plan and
 * markers are never removed, so it proves that this very payment was written.
 */
const paidMarkerOf = ({ ofInstallment, paying }: Planned, groupId: string): string | undefined =>
  ofInstallment && paying !== null ? `${planPrefix(groupId)}:entries:${paying}` : undefined;

/**
 * The statements of an action, guarded in SQL, all of it or nothing: the first
 * row is written only while the Loan and all its Entries are as they were read, and the rest only
 * once that row stands. So an action planned twice (kept by the Save Tracker and pressed again, or from
 * another tab), or on a Loan that changed since, writes nothing and has to be planned again. Sent
 * again after it was written, it changes nothing, also when the person removed it since: its row
 * then has a Delete Marker at or after its time. An Installment's payment made later has the same
 * id and a later time, so that one is written (`notDeletedSince`). Two payments of one Installment
 * can have the same row, so after the payment of an Installment its removal comes next, and the rest
 * also needs the marker that removal wrote (`paidMarkerOf`).
 */
function actionStatements(
  basis: Basis,
  made: readonly Entry[],
  planned: Planned,
  groupId: string,
  { at, changedAt }: ActionStamps,
): Statement[] {
  const { changes, paying, needs = null, edit, beside = [], after = [] } = planned;
  const [first, ...others] = made;
  if (first === undefined) throw new Error('A Loan action must write a row');
  const begun = edit === undefined ? entryStandsAs(first) : editLanded(first, edit.fields);
  const waits = paying === null ? null : stillWaiting([paying]);
  const fresh =
    edit === undefined ? notDeletedSince(first) : asRead([{ id: first.id, updatedAt: edit.base }]);
  const guard = wherePart(basis.unchanged, waits, needs, fresh);
  const marker = paidMarkerOf(planned, groupId);
  const own = marker === undefined ? begun : wherePart(begun, markerStands(marker));
  const removesPaid = ({ id }: InstallmentChange) => marker !== undefined && id === paying;
  const write = (some: readonly InstallmentChange[], also: SqlFragment) =>
    changesWhileAsRead(basis.loan, basis.waiting, some, groupId, at, also, changedAt);
  return [
    // Ahead of the first row: once that stands, the Loan is no longer unchanged.
    ...beside.map((one) => gated(one, guard)),
    edit === undefined
      ? insertEntryWhenStatement(first, guard)
      : gated(updateEntryEditorFieldsStatement(first, edit.fields), guard),
    ...write(changes.filter(removesPaid), begun),
    ...others.map((row) => insertEntryWhenStatement(row, wherePart(own, notDeletedSince(row)))),
    ...write(
      changes.filter((change) => !removesPaid(change)),
      own,
    ),
    ...after.map((one) => gated(one, own)),
  ];
}

/** The one place an action's statements and Undo record are made, from what it plans. */
async function finish(
  client: ReadClient,
  basis: Basis,
  planned: Planned,
  env: LoanActionEnv,
): Promise<LoanActionOutcome> {
  const { created: made, stamps } = await stampPayment(client, planned, basis.waiting, env);
  const touched = planned.changes.map((change) => ({
    row: changedRow(basis, change),
    removed: change.amount === null,
  }));
  return ok({
    statements: actionStatements(basis, made, planned, env.groupId, stamps),
    settles: planned.settles,
    created: made,
    paidMarker: paidMarkerOf(planned, env.groupId),
    undo: loanUndoOf(
      {
        created: made,
        changedBefore: touched.filter(({ removed }) => !removed).map(({ row }) => row),
        removed: touched.filter(({ removed }) => removed).map(({ row }) => row),
      },
      stamps.changedAt,
    ),
  });
}

export interface LoanContext {
  readonly current: LoanWithAmounts;
  readonly waiting: readonly Entry[];
  /** Every Account, to check the one a dialog chose. */
  readonly accounts: readonly Account[];
}

/** What a write that found its Installment already paid leaves: nothing to write, nothing to undo. */
export const NOTHING_WRITTEN: LoanActionDone = {
  statements: [],
  undo: loanUndoOf({ created: [], changedBefore: [], removed: [] }, utcMillis(0)),
  settles: false,
  created: [],
};

/** The Loan an action is for, as the person saw it. */
export interface SeenLoan {
  readonly loanId: LoanId;
  /**
   * The currency and side its payments had on the screen where the person pressed
   * (`paymentSide`): on a Loan with another one nothing is written. Null only where nobody saw
   * an amount.
   */
  readonly seen: MoneySide | null;
}

/**
 * The very Installment a payment must pay, with its amount, interest and Due date as read when it
 * may pay it only unchanged (Auto-pay).
 */
interface OnlyInstallment {
  readonly id: EntryId;
  readonly asRead: {
    readonly amount: number;
    /** Zero for none. */
    readonly interest: number;
    readonly dueOn: CivilDate;
  } | null;
}

const stillDue = (row: Entry | undefined, { asRead }: OnlyInstallment): boolean =>
  row !== undefined &&
  (asRead === null ||
    (row.amount === asRead.amount &&
      (row.loanInterestAmount ?? 0) === asRead.interest &&
      dueDateOf(row) === asRead.dueOn));

/**
 * Reads the Loan and its waiting Installments, plans on them, and finishes; `gone` when the Loan is.
 * An exact payment (`only`) writes only while its Installment still waits, for Auto-pay with the
 * amount, interest and Due date it had: otherwise the action writes nothing. `actionStatements`
 * holds the same again at the write. What the guard rests on is read first, so a change during the
 * reads counts too.
 * A Loan that is not as `seen` is never planned on, so no other refusal is said of it.
 */
export async function runAction(
  client: ReadClient,
  { loanId, seen }: SeenLoan,
  env: LoanActionEnv,
  plan: (context: LoanContext) => Result<Planned, LoanActionRefusal>,
  only: OnlyInstallment | null = null,
): Promise<LoanActionOutcome> {
  const asItIs = await readUnchanged(client, loanId);
  if (asItIs === null) return err('gone');
  const { unchanged, stamps } = asItIs;
  const [current, waiting, accounts] = await Promise.all([
    getLoan(client, loanId),
    readWaitingEntries(client, loanId, stamps),
    listAccounts(client),
  ]);
  if (current === null) return err('gone');
  const byId = new Map(waiting.map((row) => [row.id, row]));
  if (only !== null && !stillDue(byId.get(only.id), only)) {
    // Asked only here, after the reads: a payment that landed during them counts too.
    const paid = await holds(client, installmentWasPaid(loanId, only.id));
    return ok(paid ? NOTHING_WRITTEN : { ...NOTHING_WRITTEN, notRecorded: 'gone' });
  }
  if (seen !== null && !sameMoneySide(seen, paymentSide(current.loan))) {
    return ok({ ...NOTHING_WRITTEN, notRecorded: 'loan-changed' });
  }
  const planned = plan({ current, waiting, accounts });
  if (!planned.ok) return planned;
  return finish(client, { loan: current.loan, waiting: byId, unchanged }, planned.value, env);
}

/** One Loan action: reads, plans with the domain rules, and returns its statements and Undo record. */
export type LoanAction<Input> = (
  client: ReadClient,
  input: Input,
  env: LoanActionEnv,
) => Promise<LoanActionOutcome>;
