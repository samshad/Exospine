/** What a save without a level move sends: exactly today's statements (#738). */
import { utcMillis } from '@/domain';
import { afterEach, expect, it, vi } from 'vitest';

import {
  restyleCategoryStatement,
  sameTree,
  sameUse,
  updateCategoryStatements,
} from '../repositories/categories-repository';
import { gatedUpsert } from '../repositories/merge-guard';
import { noNewRow } from '../repositories/restore-guards-rows';
import { wherePart } from '../repositories/sql-fragment';
import { BANK, FEES, openKindSwitch, toIncome } from './kind-switch-setup';

const NOW = utcMillis(50_000);

afterEach(() => {
  vi.useRealTimers();
});

it('a rename with a new order sends the row without its Kind and the order, unguarded', async () => {
  const app = await openKindSwitch();
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  const category = { ...FEES, name: 'Costs' };
  await app.save(category, { subcategoryOrder: [BANK.id] });
  const [order, ...rest] = (app.sent.at(-1) ?? []).slice(1);
  expect(app.sent).toHaveLength(1);
  expect(app.sent[0]?.[0]).toEqual(restyleCategoryStatement(category, NOW));
  expect(order?.sql.replace(/\s+/g, ' ')).toBe(
    'UPDATE categories SET sort_order = ?, updated_at = MAX(?, updated_at + 1) WHERE id = ? AND sort_order <> ?',
  );
  expect(order?.params).toEqual([0, NOW, BANK.id, 0]);
  expect(rest).toEqual([]);
});

it('a Kind switch sends the same, its own row last, only while nothing it was checked with has changed', async () => {
  const app = await openKindSwitch();
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  const guard = wherePart(
    wherePart(sameTree(FEES, [FEES, BANK]), await sameUse(app.storage, FEES.id)),
    await noNewRow(app.storage, 'tax_filings'),
  );
  const [row, ...subcategories] = updateCategoryStatements(toIncome(), NOW);
  await app.save(toIncome());
  expect(app.sent).toEqual([
    [...subcategories, ...(row ? [row] : [])].map((one) => gatedUpsert(one, guard)),
  ]);
});
