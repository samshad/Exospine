/** A change of Kind that waits, and what is saved beside it: a filed Entry, a Subcategory, a rename (#738). */
import {
  type Category,
  type CategoryId,
  type CivilDate,
  type Entry,
  type ImportPlan,
  planLevelMove,
  utcMillis,
} from '@/domain';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';

import { FiledQuestionProvider } from '../hooks/filed-question-port';
import { useAutoPayRun } from '../hooks/use-auto-pay-run';
import { useBulkEdit } from '../hooks/use-bulk-edit-writes';
import { useMergeCategory } from '../hooks/use-category-merge';
import { useCreateCategory } from '../hooks/use-category-writes';
import { useCopyEntry } from '../hooks/use-copy-writes';
import { useCsvImport } from '../hooks/use-csv-import';
import { useSaveEntry } from '../hooks/use-entries';
import { useRestoreItem } from '../hooks/use-restore-writes';
import { useUndoGroup } from '../hooks/use-undo-group';
import { createEntryStatement } from '../repositories/entries-repository';
import { getSelectionRows } from '../repositories/selection-rows';
import { setAutoPaySettingStatement } from '../repositories/settings-repository';
import { binEntry, binned } from '../testing/bin-fixture';
import { testCategory } from '../testing/catalog-fixtures';
import { wrapperFor } from '../testing/query-wrapper';
import { FEES, filing, SALES, STUDIO } from './kind-switch-setup';
import { FOOD, HOME, openLevelMove } from './level-move-race-setup';

const AUGUST = '2026-08-10' as CivilDate;
const row = (over: Partial<Entry> = {}) =>
  binEntry('e1', { categoryId: FOOD.id, bookId: STUDIO.id, occurredOn: AUGUST, ...over });
const AT_HOME = row({ categoryId: HOME.id });
const BILL = row({ status: 'scheduled', scheduleKind: 'upcoming', dueOn: AUGUST });
const LUNCH = testCategory({
  id: 'lunch' as CategoryId,
  name: 'Lunch',
  kind: 'expense',
  parentId: FOOD.id,
});

type App = Awaited<ReturnType<typeof openLevelMove>>;

/** Every write beside the switch, on a screen that answers "Save" to the filed-return question. */
const hooksOf = ({ database }: App) => {
  const Database = wrapperFor(database);
  const wrapper = ({ children }: { children: ReactNode }) => (
    <FiledQuestionProvider value={() => Promise.resolve(true)}>
      <Database>{children}</Database>
    </FiledQuestionProvider>
  );
  return renderHook(
    () => ({
      save: useSaveEntry(),
      bulk: useBulkEdit(),
      copy: useCopyEntry(),
      csv: useCsvImport(),
      restore: useRestoreItem(),
      undo: useUndoGroup(),
      autoPay: useAutoPayRun(),
      merge: useMergeCategory(),
      create: useCreateCategory(),
    }),
    { wrapper },
  ).result.current;
};
type Hooks = ReturnType<typeof hooksOf>;

const imported = {
  booksToCreate: [],
  accountsToCreate: [],
  categoriesToCreate: [],
  entriesToSave: [row()],
  attachmentsToSave: [],
} as unknown as ImportPlan;

/** Each way a filed Entry comes to "Food": what stands before, and the press. */
const WAYS: [
  string,
  (app: App) => Promise<unknown>,
  (hooks: Hooks, app: App) => Promise<unknown>,
][] = [
  [
    'a new Entry',
    () => Promise.resolve(),
    ({ save }) => save.mutateAsync({ isNew: true, entry: row(), learned: null, next: [] }),
  ],
  [
    'an edited Entry',
    ({ works }) => works([createEntryStatement(AT_HOME)]),
    ({ save }) =>
      save.mutateAsync({
        isNew: false,
        entry: row({ updatedAt: utcMillis(9000) }),
        fields: ['categoryId'] as never,
        learned: null,
        next: [],
      }),
  ],
  [
    'a bulk change of Category',
    ({ works }) => works([createEntryStatement(AT_HOME)]),
    async ({ bulk }, { storage }) =>
      bulk.mutateAsync({
        rows: await getSelectionRows(storage, ['e1'] as never),
        pick: {
          action: 'category',
          categoryId: FOOD.id,
          subcategoryId: null,
          pickedKind: 'expense',
        },
      }),
  ],
  ['a copy', () => Promise.resolve(), ({ copy }) => copy.mutateAsync(row())],
  ['an import', () => Promise.resolve(), ({ csv }) => csv.mutateAsync(imported)],
  [
    'a Restore',
    ({ database }) => binned(database, row()),
    ({ restore }) => restore.mutateAsync({ itemId: 'g-e1:e1' }),
  ],
  [
    'the Undo of a delete',
    ({ database }) => binned(database, row()),
    ({ undo }) => undo.mutateAsync('g-e1'),
  ],
  [
    'Auto-pay',
    ({ works }) =>
      works([
        createEntryStatement(BILL),
        setAutoPaySettingStatement('upcoming', true, utcMillis(1)),
      ]),
    ({ autoPay }) => autoPay.mutateAsync({ today: AUGUST }),
  ],
  [
    'a merge of its Category',
    ({ works }) => works([createEntryStatement(AT_HOME)]),
    ({ merge }) => merge.mutateAsync({ source: HOME, target: FOOD }),
  ],
];

const under = (main: Category): [Category, { move: never }] => {
  const plan = planLevelMove({ categoryId: FOOD.id, parentId: main.id }, [FEES, FOOD, HOME, SALES]);
  if (!plan.ok) throw new Error(plan.error);
  return [plan.value.category, { move: plan.value as never }];
};
const SWITCH: Parameters<App['keep']> = [{ ...FOOD, kind: 'income' }];
const CHANGES: [string, Parameters<App['keep']>][] = [
  ['a switch', SWITCH],
  ['a move under income', under(SALES)],
];

const changedSide = ({ storage }: App) =>
  storage.query(
    `SELECT e.id FROM entries e JOIN categories c ON c.id IN (e.category_id, e.subcategory_id)
     WHERE c.kind = 'income' AND e.status = 'posted'`,
  );
const told = (app: App) => app.onLate.mock.calls.map(([late]) => [late.kind, late.category.name]);
const isChange = (sql: string) => /UPDATE categories SET (name|parent_id)/.test(sql);

describe.each(CHANGES)('%s of "Food" and a filed Entry', (_change, change) => {
  it.each(WAYS)('waits, and is written in the same go before %s', async (_n, before, press) => {
    const app = await openLevelMove(filing());
    await before(app);
    const hooks = hooksOf(app);
    await app.keep(...change);
    await act(() => press(hooks, app).catch(() => undefined));
    await app.storageBack();
    expect(await changedSide(app)).toEqual([]);
  });

  it.each(WAYS)('still waits when %s is written', async (_n, before, press) => {
    const app = await openLevelMove(filing());
    await before(app);
    const hooks = hooksOf(app);
    await app.keep(...change);
    app.disk.write = (statements, ...rest) =>
      statements.some(({ sql }) => isChange(sql))
        ? Promise.reject(new Error('disk full'))
        : app.works(statements, ...rest);
    await act(() => press(hooks, app).catch(() => undefined));
    app.disk.write = app.works;
    await app.storageBack();
    expect(await changedSide(app)).toEqual([]);
    expect(told(app)).toEqual([['refused', 'Food']]);
  });

  it.each(WAYS)('is pressed while %s waits', async (_n, before, press) => {
    const app = await openLevelMove(filing());
    await before(app);
    const hooks = hooksOf(app);
    app.disk.write = () => Promise.reject(new Error('disk full'));
    await act(() => press(hooks, app).catch(() => undefined));
    app.disk.write = app.works;
    await act(() => app.save(...change).catch(() => undefined));
    await app.storageBack();
    expect(await changedSide(app)).toEqual([]);
  });
});

it.each<[string, Parameters<App['keep']>]>([
  ['a switch', SWITCH],
  ['a move under "Home"', under(HOME)],
  ['a move under income', under(SALES)],
])('a new Subcategory of "Food" while %s waits leaves no broken tree', async (_name, change) => {
  const app = await openLevelMove();
  const { create } = hooksOf(app);
  await app.keep(...change);
  await act(() => create.mutateAsync(LUNCH).catch(() => undefined));
  await app.storageBack();
  expect(await app.brokenTree()).toEqual([]);
});

it('a switch that a rename from an older form replaces is told', async () => {
  const app = await openLevelMove();
  await app.keep(...SWITCH);
  await app.keep({ ...FOOD, name: 'Meals' });
  await app.storageBack();
  expect(await app.kindOf(FOOD.id)).toBe('expense');
  expect(told(app)).toEqual([['failed', 'Food']]);
});
