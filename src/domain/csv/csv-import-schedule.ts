import { mayHaveSchedule } from '../entries/entry-kind-rules';
import { NO_IMPORT_SCHEDULE } from './csv-parse-helpers';
import type { ParsedImportRow } from './csv-parse-row';

/** What an import does with a row whose kind may not have a schedule. */
export type ImportSchedule =
  | { readonly kind: 'keep'; readonly row: ParsedImportRow }
  | { readonly kind: 'dropped'; readonly row: ParsedImportRow; readonly note: string }
  | { readonly kind: 'refused'; readonly reason: string };

const CORRECTION_TEXTS = {
  waiting: "A balance correction can't be scheduled",
  dropped: 'Balance corrections will be imported without their schedule',
};
const TAX_TEXTS = {
  waiting: "A tax payment or refund can't be scheduled",
  dropped: 'Tax payments and refunds will be imported without their schedule',
};

/**
 * A waiting row of such a kind is refused; a paid or skipped one loses every schedule field.
 * It is `dropped`, which shows the note, only when it had a kind, a Due Date or a Series.
 * A tax payment or refund is always paid, so a skipped one is refused too.
 */
export function importSchedule(row: ParsedImportRow): ImportSchedule {
  if (mayHaveSchedule(row.kind)) return { kind: 'keep', row };
  const texts = row.kind === 'tax-settlement' ? TAX_TEXTS : CORRECTION_TEXTS;
  if (row.status === 'scheduled' || (row.status === 'skipped' && texts === TAX_TEXTS)) {
    return { kind: 'refused', reason: `Row ${String(row.rowNumber)}: ${texts.waiting}` };
  }
  const { scheduleKind, dueOn, seriesId } = row.schedule;
  const kept = { ...row, schedule: NO_IMPORT_SCHEDULE };
  return scheduleKind === null && dueOn === null && seriesId === null
    ? { kind: 'keep', row: kept }
    : { kind: 'dropped', row: kept, note: texts.dropped };
}
