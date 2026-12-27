/** A Category merge pressed while an earlier change still waited to be saved (#738, points 1 and 3). */
import { planLevelMove } from '@/domain';
import { act } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { listCategories } from '../repositories/categories-repository';
import { listSavedReports } from '../repositories/saved-reports-repository';
import { reportStateOf } from '../testing/saved-report-fixture';
import {
  budget,
  edited,
  limitOn,
  open,
  other,
  reportId,
  source,
  target,
} from './category-merge-guard-setup';

describe('Category merge after an edit that waited', () => {
  it('a: keeps the new name and amount of the Budget', async () => {
    const app = await open();
    await app.keep(() => app.hooks().editBudget.mutateAsync(edited));
    await act(async () => {
      await app.mergeCategory();
    });
    const { budget: after } = await app.stored();
    expect([after.name, after.amount]).toEqual(['Food', 75000]);
    expect(after.includedCategoryIds).toEqual([target.id]);
  });

  it('a: keeps what was added to the lists of the Budget', async () => {
    const app = await open();
    const lists = { includedCategoryIds: [source.id, other.id] };
    await app.keep(() => app.hooks().editBudget.mutateAsync({ ...budget, ...lists }));
    await act(async () => {
      await app.mergeCategory();
    });
    const { budget: after } = await app.stored();
    expect(after.includedCategoryIds).toEqual([target.id, other.id]);
  });

  it('b: keeps the new search of the Saved Report', async () => {
    const app = await open();
    const state = reportStateOf({ search: 'new', categoryIds: [source.id] });
    await app.keep(() => app.hooks().editReport.mutateAsync({ id: reportId, state }));
    await act(app.mergeCategory);
    const [report] = await listSavedReports(app.db);
    expect(report?.state.filter.search).toBe('new');
    expect(report?.state.filter.categoryIds).toEqual([target.id]);
  });

  it('b2: a Budget whose delete waited is in the bin with the new ids', async () => {
    const app = await open();
    await app.keep(() => app.hooks().removeBudget.mutateAsync({ budgetId: budget.id }));
    await act(async () => {
      await app.mergeCategory();
    });
    const rows = await app.db.query<{ rows_json: string }>(
      'SELECT rows_json FROM recently_deleted',
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]?.rows_json).not.toContain(source.id);
  });

  it('e: takes along a limit that waited', async () => {
    const app = await open();
    await app.keep(() => app.hooks().setLimit.mutateAsync(limitOn(source.id, 5000)));
    await act(app.mergeCategory);
    expect(await app.orphanLimits()).toEqual([]);
    expect((await app.stored()).limits).toEqual([limitOn(target.id, 5000)]);
  });

  it('c: makes no third level when the target became a Subcategory', async () => {
    const app = await open();
    const move = planLevelMove(
      { categoryId: target.id, parentId: other.id },
      await listCategories(app.db),
    );
    if (!move.ok) throw new Error(move.error);
    await app.keep(() =>
      app.hooks().saveCategory.mutateAsync({
        category: move.value.category,
        switchesKind: false,
        subcategoryOrder: null,
        move: move.value,
      }),
    );
    await act(() => app.mergeCategory().catch(() => undefined));
    expect(await app.brokenRows()).toEqual([]);
    expect(await app.ids()).not.toContain(source.id);
    expect(await app.mergeMarkers()).toHaveLength(1);
  });

  it('c: moves nothing to a target that was deleted', async () => {
    const app = await open();
    await app.keep(() => app.hooks().removeCategory.mutateAsync({ category: target }));
    await act(() => app.mergeCategory().catch(() => undefined));
    expect(await app.brokenRows()).toEqual([]);
    expect(await app.ids()).toContain(source.id);
    expect(await app.mergeMarkers()).toEqual([]);
  });

  it('c: lands, and a target that waited to change its Kind keeps it', async () => {
    const app = await open();
    const category = { ...target, kind: 'income' as const };
    await app.keep(() =>
      app.hooks().saveCategory.mutateAsync({
        category,
        switchesKind: true,
        subcategoryOrder: null,
        move: null,
      }),
    );
    await act(() => app.mergeCategory().catch(() => undefined));
    await app.storageBack();
    expect(await app.brokenRows()).toEqual([]);
    expect(await app.ids()).not.toContain(source.id);
    const rows = await listCategories(app.db);
    expect(rows.find(({ id }) => id === target.id)?.kind).toBe('expense');
  });
});
