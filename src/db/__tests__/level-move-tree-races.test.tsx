/** A level move beside another write to the Categories or to what names them (#738). */
import { type CategoryId, type SavedReportId, utcMillis } from '@/domain';
import { expect, it } from 'vitest';

import type { Statement } from '../client/db-client';
import { updateCategoryStatements } from '../repositories/categories-repository';
import { mergeCategoryStatements } from '../repositories/category-merge-statements';
import {
  createSavedReportStatements,
  updateSavedReportStateStatement,
} from '../repositories/saved-reports-repository';
import { categorySeed, testCategory } from '../testing/catalog-fixtures';
import { reportStateOf } from '../testing/saved-report-fixture';
import { BANK, FEES, SALES } from './kind-switch-setup';
import { FOOD, HOME, openLevelMove } from './level-move-race-setup';

const NOW = utcMillis(9000);
const REPORT = 'r-1' as SavedReportId;
const report = createSavedReportStatements(
  {
    id: REPORT,
    name: 'Bank',
    state: reportStateOf({ categoryIds: [FEES.id], subcategoryIds: [BANK.id] }),
    sortOrder: 0,
    createdAt: utcMillis(1),
    updatedAt: utcMillis(1),
  },
  utcMillis(1),
);
type App = Awaited<ReturnType<typeof openLevelMove>>;
const between = (app: App, statements: readonly Statement[]) => {
  app.beforeNextWrite(() => Promise.resolve(statements));
};
const stateOfReport = async (app: App) =>
  (await app.storage.query<{ state: string }>('SELECT * FROM saved_reports')).map((row) =>
    JSON.stringify(row),
  );

it('a Saved Report saved between the read and the write follows the move', async () => {
  const app = await openLevelMove();
  between(app, report);
  await app.move(FOOD.id);
  const [row] = await stateOfReport(app);
  expect(row).toContain(FOOD.id);
});

it('an edit of a Saved Report between the read and the write is not lost', async () => {
  const app = await openLevelMove(...report);
  const state = reportStateOf({
    search: 'cheque',
    categoryIds: [FEES.id],
    subcategoryIds: [BANK.id],
  });
  between(app, [updateSavedReportStateStatement(REPORT, state, NOW)]);
  await app.move(FOOD.id);
  const [row] = await stateOfReport(app);
  expect(row).toContain('cheque');
});

it.each<[string, (app: App) => Promise<readonly Statement[]>]>([
  [
    'becomes a Subcategory',
    () =>
      Promise.resolve([
        { sql: "UPDATE categories SET parent_id = 'home', updated_at = 9 WHERE id = 'food'" },
      ]),
  ],
  [
    'is merged',
    async (app) => {
      const merge = await mergeCategoryStatements(app.storage, FOOD, HOME, NOW);
      if (!merge.ok) throw new Error(merge.error);
      return merge.value;
    },
  ],
  ['is deleted', () => Promise.resolve([{ sql: "DELETE FROM categories WHERE id = 'food'" }])],
  [
    'changes its Kind',
    () => Promise.resolve(updateCategoryStatements({ ...FOOD, kind: SALES.kind }, NOW)),
  ],
])(
  'leaves no broken Category or pair when the new main Category %s first',
  async (_name, write) => {
    const app = await openLevelMove();
    app.beforeNextWrite(() => write(app));
    await app.move(FOOD.id).catch(() => undefined);
    const rows = { tree: await app.brokenTree(), pairs: await app.brokenPairs() };
    expect(rows).toEqual({ tree: [], pairs: [] });
  },
);

it('makes no third level when a Subcategory is added to the moved main Category first', async () => {
  const app = await openLevelMove();
  const added = testCategory({ id: 'rent' as CategoryId, name: 'Rent', parentId: HOME.id });
  between(app, categorySeed([added]));
  await app.move(FOOD.id, HOME.id).catch(() => undefined);
  expect(await app.brokenTree()).toEqual([]);
});
