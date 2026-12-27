import type { Entry } from './entry';

/** One Entry, or every half of one Transfer; never empty. */
export type TransferUnit = [Entry, ...Entry[]];

/** Rows as one unit per Entry, or per Transfer (both halves of kind transfer, by `transferGroup`), in input order. */
export function transferUnits(rows: readonly Entry[]): TransferUnit[] {
  const units: TransferUnit[] = [];
  const byTransfer = new Map<string, TransferUnit>();
  for (const row of rows) {
    if (row.kind !== 'transfer' || row.transferGroup === null) {
      units.push([row]);
      continue;
    }
    const unit = byTransfer.get(row.transferGroup);
    if (unit === undefined) {
      const created: TransferUnit = [row];
      byTransfer.set(row.transferGroup, created);
      units.push(created);
    } else {
      unit.push(row);
    }
  }
  return units;
}
