/** A payment by hand is not asked for the Due date; only Auto-pay is (#737). */
import { RESOLUTION_FIELDS } from '@/domain';
import { expect, it } from 'vitest';

import {
  insertEntryWhenStatement,
  updateEntryEditorFieldsStatement,
} from '../repositories/entries-repository';
import { gated } from '../repositories/guarded-delete-statements';
import { notDeletedSince } from '../repositories/loan-guards';
import { resolutionStatements, stillWaiting } from '../repositories/schedule-statements';
import { wherePart } from '../repositories/sql-fragment';
import { bill } from './schedule-fixtures';

const before = bill('b', '2026-12-05');
const paid = { ...before, status: 'posted' as const };
const next = bill('n', '2027-01-05');
const plan = { before: [before], rows: [paid], next: [next] };

const notEditedSince = (id: string, updatedAt: number) => ({
  sql: `(NOT EXISTS (SELECT 1 FROM entries WHERE status = 'scheduled' AND id = ? AND updated_at > ?))`,
  params: [id, updatedAt],
});

it('gives a payment by hand the waiting, updated_at, and Delete Marker age guards', () => {
  const waits = wherePart(
    stillWaiting([before.id]),
    notEditedSince(before.id, before.updatedAt + 1),
    notDeletedSince(next),
  );
  expect(resolutionStatements(plan, RESOLUTION_FIELDS)).toStrictEqual([
    insertEntryWhenStatement(next, waits),
    gated(updateEntryEditorFieldsStatement(paid, RESOLUTION_FIELDS), waits),
  ]);
});
