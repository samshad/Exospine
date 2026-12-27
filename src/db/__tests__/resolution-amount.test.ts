// @vitest-environment node
/**
 * Auto-pay asks every row of its plan for the amount as read, so two rows written together are
 * paid or neither (#737). A stored Transfer's halves cannot differ (the ledger check refuses it),
 * so here the difference is in what was read.
 */
import { RESOLUTION_FIELDS } from '@/domain';
import { expect, it } from 'vitest';

import { resolutionStatements } from '../repositories/schedule-statements';
import { openBinDatabase } from '../testing/bin-fixture';
import { entrySeed } from '../testing/seeds';
import { amountOf, bill } from './schedule-fixtures';

const rows = [bill('out', '2026-12-05'), bill('in', '2026-12-05')];
const paid = rows.map((row) => ({ ...row, status: 'posted' as const }));

it.each([
  ['neither', 'the same', ['posted', 'posted']],
  ['out', 'another', ['scheduled', 'scheduled']],
  ['in', 'another', ['scheduled', 'scheduled']],
])('when %s was read with another amount (stored is %s)', async (half, _, statuses) => {
  const { client, tracker } = await openBinDatabase();
  await tracker.write('entry:seed', entrySeed(rows));
  const before = rows.map((row) =>
    row.id === half ? { ...row, amount: amountOf(row.amount + 1) } : row,
  );
  const plan = { before, rows: paid, next: [] };
  await tracker.write(
    'entry:auto-pay',
    resolutionStatements(plan, RESOLUTION_FIELDS, { onlyIfDueAsRead: true }),
  );
  const stored = await client.query<{ status: string }>('SELECT status FROM entries ORDER BY id');
  expect(stored.map((row) => row.status)).toEqual(statuses);
});
