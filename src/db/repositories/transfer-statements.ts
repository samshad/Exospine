import type { Entry } from '@/domain';

import type { Statement } from '../client/db-client';
import { insertEntryWhenStatement, updateEntryEditorFieldsStatement } from './entries-repository';
import type { EntryEditFields } from './entry-columns';
import { gated } from './guarded-delete-statements';
import { notDeleted, notDeletedSince } from './loan-guards';
import { insertEntryOnceStatement, untilNewLanded } from './repeat-statements';
import { POSTED, type SqlFragment, wherePart } from './sql-fragment';

/** Both halves of a new Transfer, From (out) first; run together in one batch. */
export function createTransferStatements(halves: readonly [Entry, Entry]): Statement[] {
  return halves.map(insertEntryOnceStatement);
}

/** Both halves of an edited Transfer, From (out) first, each writing the same fields; one batch. */
export function updateTransferStatements(
  halves: readonly [Entry, Entry],
  fields: EntryEditFields,
): Statement[] {
  return halves.map((half) => updateEntryEditorFieldsStatement(half, fields));
}

/** The converted Entry is this switch's half now. */
export const isSwitched = ({ id, transferGroup }: Entry): SqlFragment => ({
  sql: 'EXISTS (SELECT 1 FROM entries WHERE id = ? AND transfer_group = ?)',
  params: [id, transferGroup],
});

/** A new half of a switch, added only when the Entry `updated` did become its other half. */
export const insertSwitchedHalfStatement = (half: Entry, updated: Entry): Statement =>
  insertEntryWhenStatement(half, wherePart(notDeleted(half), isSwitched(updated)));

/** A half of a switch's next occurrence: the same, but its worked-out id may have been used before. */
export const insertSwitchedNextStatement = (next: Entry, updated: Entry): Statement =>
  insertEntryWhenStatement(next, wherePart(notDeletedSince(next), isSwitched(updated)));

/**
 * A converted Standard Entry (updated in place) and its new other half; run together in one batch.
 * The listed-fields update leaves tax alone, so a third statement clears it: a Transfer has no tax.
 * Sent again it changes nothing: the new half tells that it was written.
 *
 * A kept switch may land after the Entry was unpaid or deleted (#700): then none of the three writes.
 * Only the update asks for a paid Entry, because a switch dated ahead has just made it wait; the
 * other two ask whether the Entry became this switch's half.
 */
export function convertToTransferStatements(
  updated: Entry,
  created: Entry,
  fields: EntryEditFields,
): Statement[] {
  return [
    gated(untilNewLanded(updateEntryEditorFieldsStatement(updated, fields), created.id), {
      sql: POSTED,
      params: [],
    }),
    gated(
      untilNewLanded(
        {
          sql: `UPDATE entries SET tax_rate_id = NULL, tax_label = NULL, tax_rate = NULL,
            tax_amount = NULL, tax_is_manual = 0 WHERE id = ?`,
          params: [updated.id],
        },
        created.id,
      ),
      isSwitched(updated),
    ),
    insertSwitchedHalfStatement(created, updated),
  ];
}
