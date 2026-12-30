import { isWaitingInstallment } from '../loans/installment-changes';
import { ENTRY_KINDS, ENTRY_STATUSES } from '../entries/entry-facts';
import { oneOf } from '../one-of';
import { nextIdOf, paymentIdOf } from '../schedule/next-id';
import type { BackupData, BackupEntryRow } from '../snapshot/backup-row-schemas';
import { derivedInstallmentId } from './derived-ids';
import type { Markers } from './markers';
import { sameRow } from './merge-row';

interface Run {
  readonly local: BackupData;
  readonly incoming: readonly BackupData[];
  /** Item keys of the Entries that Auto-pay made and nobody has touched since. */
  readonly autoMade: ReadonlySet<string>;
  /** The merged Entries by id; rows are removed from it here. */
  readonly entries: Map<string, BackupEntryRow>;
  readonly markers: Markers;
}

/** A Transfer's two halves are one item. */
const itemKey = (row: BackupEntryRow): string => row.transfer_group ?? row.id;

const byId = (rows: readonly BackupEntryRow[]) => new Map(rows.map((row) => [row.id, row]));

/** Takes a row out, with a marker 1 ms after it: a later Auto-pay can make its id again. */
function takeBack(
  { entries, markers }: Pick<Run, 'entries' | 'markers'>,
  row: BackupEntryRow,
): void {
  entries.delete(row.id);
  markers.mark('entries', row.id, row.updated_at + 1);
}

/**
 * A person changed this row before Auto-pay paid it (and so marked it `autoMade`): Auto-pay makes a
 * row with `updated_at = created_at` and pays it 1 ms later, and any edit adds at least 1 ms more.
 */
const changedByPerson = (row: BackupEntryRow): boolean => row.updated_at > row.created_at + 1;

/**
 * The bills that Auto-pay made after a payment that another Device has beaten: `_n1`, `_n2` and so
 * on, up to the first row that is not in `autoMade`, that an incoming file has or that a person
 * changed.
 */
function dropBillsAfterBeaten(run: Run, incomingIds: ReadonlySet<string>): void {
  const local = byId(run.local.entries);
  // By item: a change to either half of a Transfer keeps both.
  const changed = new Set(run.local.entries.filter(changedByPerson).map(itemKey));
  const beaten = run.local.entries.filter((row) => {
    if (row.status === 'scheduled' || !run.autoMade.has(itemKey(row))) return false;
    const merged = run.entries.get(row.id);
    return merged === undefined || !sameRow(merged, row);
  });
  const starts = new Map<string, string[]>();
  for (const row of beaten) {
    starts.set(itemKey(row), [...(starts.get(itemKey(row)) ?? []), row.id]);
  }
  for (const start of starts.values()) {
    let ids: readonly string[] = start;
    while (ids.length > 0) {
      const rows = ids.flatMap((id) => local.get(nextIdOf(id) ?? '') ?? []);
      const stops = (row: BackupEntryRow) =>
        !run.autoMade.has(itemKey(row)) || incomingIds.has(row.id) || changed.has(itemKey(row));
      if (rows.some(stops)) break;
      for (const row of rows) takeBack(run, row);
      ids = rows.map((row) => row.id);
    }
  }
}

/**
 * The payment of an Installment goes when another Device changed the Installment after Auto-pay
 * removed it, or removed it too (a marker wins a tie), and no file holds that payment.
 */
function dropBeatenPayments(run: Run, incomingIds: ReadonlySet<string>): void {
  const here = byId(run.local.entries);
  for (const payment of run.local.entries) {
    const id = derivedInstallmentId(payment.id);
    if (id === null || here.has(id)) continue;
    if (!run.autoMade.has(payment.id) || incomingIds.has(payment.id)) continue;
    const paidAt = Math.max(
      -1,
      ...run.local.delete_markers
        .filter((m) => m.table_name === 'entries' && m.row_id === id)
        .map((m) => m.deleted_at),
    );
    if (paidAt < 0) continue;
    const beaten = run.incoming.some(
      (data) =>
        data.entries.some((row) => row.id === id && row.updated_at > paidAt) ||
        data.delete_markers.some(
          (m) => m.table_name === 'entries' && m.row_id === id && m.deleted_at >= paidAt,
        ),
    );
    if (beaten && run.entries.has(payment.id)) takeBack(run, payment);
  }
}

/** An Installment that still waits. */
export function isWaitingRow(row: BackupEntryRow): boolean {
  const kind = oneOf(ENTRY_KINDS, row.kind);
  const status = oneOf(ENTRY_STATUSES, row.status);
  return kind !== null && status !== null && isWaitingInstallment({ kind, status });
}

/**
 * No Installment is paid twice: one that still waits beside its stored payment goes. Without
 * that payment the marker a merge made for it no longer counts: it stays, stamped 1 ms above
 * that marker, so that no Device takes it out again.
 */
function settleInstallments({ entries, markers }: Run): void {
  for (const row of [...entries.values()]) {
    if (!isWaitingRow(row)) continue;
    if (entries.has(paymentIdOf(row.id) ?? '')) {
      takeBack({ entries, markers }, row);
      continue;
    }
    const made = markers.mergeMade('entries', row.id);
    if (made >= row.updated_at) entries.set(row.id, { ...row, updated_at: made + 1 });
  }
}

export function settleAutoPayments(run: Run): void {
  const incomingIds = new Set(run.incoming.flatMap((data) => data.entries.map((row) => row.id)));
  dropBillsAfterBeaten(run, incomingIds);
  dropBeatenPayments(run, incomingIds);
  settleInstallments(run);
}
