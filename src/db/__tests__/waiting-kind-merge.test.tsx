/** A Category merge beside a change of Kind that waits: which one was pressed first decides (#738). */
import {
  type Category,
  type CategoryId,
  type CategoryKind,
  type CivilDate,
  planLevelMove,
} from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useMergeCategory } from '../hooks/use-category-merge';
import { createEntryStatement } from '../repositories/entries-repository';
import { binEntry } from '../testing/bin-fixture';
import { categorySeed, testCategory } from '../testing/catalog-fixtures';
import { wrapperFor } from '../testing/query-wrapper';
import { FEES, filing, SALES, STUDIO } from './kind-switch-setup';
import { FOOD, HOME, openLevelMove } from './level-move-race-setup';

const PRESSED = Date.UTC(2026, 8, 1);
const later = (ms = 1000) => vi.setSystemTime(Date.now() + ms);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: PRESSED });
});
afterEach(() => {
  vi.useRealTimers();
});

const RENT = testCategory({
  id: 'rent' as CategoryId,
  name: 'Rent',
  kind: 'expense',
  parentId: HOME.id,
});
const entryOn = (id: string, category: Category) =>
  createEntryStatement(
    binEntry(id, {
      categoryId: category.id,
      bookId: STUDIO.id,
      occurredOn: '2026-08-10' as CivilDate,
    }),
  );

type App = Awaited<ReturnType<typeof openLevelMove>>;
type Press = Parameters<App['keep']>;

const under = (main: Category): Press => {
  const plan = planLevelMove({ categoryId: FOOD.id, parentId: main.id }, [FEES, FOOD, HOME, SALES]);
  if (!plan.ok) throw new Error(plan.error);
  return [plan.value.category, { move: plan.value }];
};
const SWITCH: Press = [{ ...FOOD, kind: 'income' }];
const CHANGES: [string, Press][] = [
  ['a switch', SWITCH],
  ['a move under income', under(SALES)],
];

/** "Home" with one Entry, merged into "Food". */
const mergeOf = ({ database }: App, source = HOME, target = FOOD, onLate = vi.fn()) => {
  const { result } = renderHook(() => useMergeCategory(onLate), { wrapper: wrapperFor(database) });
  return () => act(() => result.current.mutateAsync({ source, target }).catch(() => undefined));
};
const refuses = () => Promise.reject(new Error('disk full'));
const isChange = (sql: string) => /UPDATE categories SET (name|parent_id)/.test(sql);
const told = (app: App) => app.onLate.mock.calls.map(([late]) => [late.kind, late.category.name]);
/** The main Category and the Kind of the Entry that the merge brings along. */
const mergedEntry = async ({ storage }: App) =>
  (
    await storage.query<{ main: string; kind: CategoryKind }>(
      `SELECT c.id AS main, c.kind FROM entries e JOIN categories c ON c.id = e.category_id
       WHERE e.id = 'old'`,
    )
  )[0];
const whole = async (app: App) => [await app.brokenTree(), await app.brokenPairs()];

/** How the merge comes beside the change that waits. */
const ORDERS: [string, (app: App, merge: () => Promise<unknown>) => Promise<unknown>][] = [
  ['in the same go', (_app, merge) => merge()],
  [
    'between, while the change still waits',
    async (app, merge) => {
      app.disk.write = (statements, ...rest) =>
        statements.some(({ sql }) => isChange(sql)) ? refuses() : app.works(statements, ...rest);
      await merge();
      app.disk.write = app.works;
    },
  ],
  [
    'as a merge that waits too',
    async (app, merge) => {
      app.disk.write = refuses;
      await merge();
      app.disk.write = app.works;
    },
  ],
];

describe.each(CHANGES)('%s of "Food" waits, then a merge into it is pressed', (_change, change) => {
  it.each(ORDERS)('%s: the merge lands, the change is told as not saved', async (_n, press) => {
    const app = await openLevelMove(entryOn('old', HOME));
    const merge = mergeOf(app);
    await app.keep(...change);
    later();
    await press(app, merge);
    await app.storageBack();
    expect(await app.place(HOME.id)).toBeUndefined();
    expect(await app.place(FOOD.id)).toEqual({ parent_id: null, kind: 'expense' });
    expect(await mergedEntry(app)).toEqual({ main: FOOD.id, kind: 'expense' });
    expect(told(app)).toEqual([['failed', 'Food']]);
    expect(await whole(app)).toEqual([[], []]);
  });

  it('lands with the merged Entry when it is pressed again', async () => {
    const app = await openLevelMove(entryOn('old', HOME));
    const merge = mergeOf(app);
    await app.keep(...change);
    later();
    await merge();
    await app.storageBack();
    later();
    await act(() => app.save(...change));
    expect(await mergedEntry(app)).toMatchObject({ kind: 'income' });
    expect(app.onLate).toHaveBeenCalledOnce();
    expect(await whole(app)).toEqual([[], []]);
  });

  it('a filed Entry that the merge brings refuses the change, before "failed"', async () => {
    const app = await openLevelMove(filing(), entryOn('old', HOME));
    const merge = mergeOf(app);
    await app.keep(...change);
    later();
    await merge();
    await app.storageBack();
    expect(await mergedEntry(app)).toEqual({ main: FOOD.id, kind: 'expense' });
    expect(told(app)).toEqual([['refused', 'Food']]);
  });

  it('pressed in the same millisecond: counts as pressed after the change', async () => {
    const app = await openLevelMove(entryOn('old', HOME));
    const merge = mergeOf(app);
    await app.keep(...change);
    await merge();
    await app.storageBack();
    expect(await mergedEntry(app)).toEqual({ main: FOOD.id, kind: 'expense' });
    expect(told(app)).toEqual([['failed', 'Food']]);
  });
});

describe.each(CHANGES)('a merge into "Food" waits, then %s is pressed', (_change, change) => {
  it.each([
    ['storage is back at the press', false],
    ['both wait', true],
  ])('%s: both land, and nothing is told', async (_n, bothWait) => {
    const app = await openLevelMove(entryOn('old', HOME));
    const merge = mergeOf(app);
    app.disk.write = refuses;
    await merge();
    later();
    if (!bothWait) app.disk.write = app.works;
    await act(() => app.save(...change).catch(() => undefined));
    app.disk.write = app.works;
    later();
    await app.storageBack();
    expect(await app.place(HOME.id)).toBeUndefined();
    expect(await mergedEntry(app)).toMatchObject({ kind: 'income' });
    expect(app.onLate).not.toHaveBeenCalled();
    expect(await whole(app)).toEqual([[], []]);
  });
});

it.each(CHANGES)(
  'a filed Entry of a merge that waits refuses %s pressed later',
  async (_n, change) => {
    const app = await openLevelMove(filing(), entryOn('old', HOME));
    const merge = mergeOf(app);
    app.disk.write = refuses;
    await merge();
    later();
    await app.keep(...change);
    await app.storageBack();
    expect(await mergedEntry(app)).toEqual({ main: FOOD.id, kind: 'expense' });
    expect(told(app)).toEqual([['refused', 'Food']]);
  },
);

it('a merge pressed first, but planned again beside a waiting move under income: the move is told', async () => {
  const app = await openLevelMove(entryOn('old', HOME));
  const lateMerge = vi.fn();
  const merge = mergeOf(app, HOME, FOOD, lateMerge);
  await app.keep({ ...FEES, name: 'Costs' });
  app.disk.write = refuses;
  await merge();
  later();
  await app.keep(...under(SALES));
  later();
  await app.storageBack();
  expect(await mergedEntry(app)).toEqual({ main: FOOD.id, kind: 'expense' });
  expect(told(app)).toEqual([['failed', 'Food']]);
  expect(lateMerge).not.toHaveBeenCalled();
});

it('the marker of a merge has the time of its press, not the time it was written', async () => {
  const app = await openLevelMove(entryOn('old', HOME));
  const merge = mergeOf(app);
  app.disk.write = refuses;
  await merge();
  app.disk.write = app.works;
  later();
  await app.storageBack();
  expect(
    await app.storage.query("SELECT deleted_at FROM delete_markers WHERE id LIKE 'merge:%'"),
  ).toEqual([{ deleted_at: PRESSED }]);
});

it('a merge of two other Categories holds a switch back from nothing', async () => {
  const app = await openLevelMove(entryOn('old', HOME));
  const merge = mergeOf(app, HOME, FEES);
  await app.keep(...SWITCH);
  later();
  await merge();
  await app.storageBack();
  expect(await app.kindOf(FOOD.id)).toBe('income');
  expect(app.onLate).not.toHaveBeenCalled();
});

it('a merge pressed first, but planned again when the switch has landed, is told as refused', async () => {
  const app = await openLevelMove(entryOn('old', HOME));
  const lateMerge = vi.fn();
  const merge = mergeOf(app, HOME, FOOD, lateMerge);
  await app.keep({ ...FEES, name: 'Costs' });
  app.disk.write = refuses;
  await merge();
  app.disk.write = app.works;
  later();
  await app.keep(...SWITCH);
  later();
  await app.storageBack();
  // Its Entry stays where it was: nothing changes its Kind unasked.
  expect(await mergedEntry(app)).toEqual({ main: HOME.id, kind: 'expense' });
  expect(await app.kindOf(FOOD.id)).toBe('income');
  expect(app.onLate).not.toHaveBeenCalled();
  expect(lateMerge.mock.calls).toMatchObject([[{ kind: 'refused' }]]);
});

it('a merge of two other Categories holds back a move under income: told, and lands when pressed again', async () => {
  const app = await openLevelMove(entryOn('old', HOME));
  const merge = mergeOf(app, HOME, FEES);
  await app.keep(...under(SALES));
  later();
  await merge();
  await app.storageBack();
  expect(told(app)).toEqual([['failed', 'Food']]);
  await act(() => app.save(...under(SALES)));
  expect(await app.place(FOOD.id)).toEqual({ parent_id: SALES.id, kind: 'income' });
});

describe('a level move that keeps the Kind waits, then a merge into "Food" is pressed', () => {
  it('lands after the merge, with the merged Entry', async () => {
    const app = await openLevelMove(entryOn('old', HOME));
    const merge = mergeOf(app);
    await app.keep(...under(FEES));
    later();
    await merge();
    await app.storageBack();
    expect(await app.place(FOOD.id)).toEqual({ parent_id: FEES.id, kind: 'expense' });
    expect(await mergedEntry(app)).toEqual({ main: FEES.id, kind: 'expense' });
    expect(app.onLate).not.toHaveBeenCalled();
    expect(await whole(app)).toEqual([[], []]);
  });

  it('is told as not saved when the merge brings a Subcategory: no third level', async () => {
    const app = await openLevelMove(entryOn('old', HOME), ...categorySeed([RENT]));
    const merge = mergeOf(app);
    await app.keep(...under(FEES));
    later();
    await merge();
    await app.storageBack();
    expect(await app.place(RENT.id)).toEqual({ parent_id: FOOD.id, kind: 'expense' });
    expect(await app.place(FOOD.id)).toEqual({ parent_id: null, kind: 'expense' });
    expect(told(app)).toEqual([['failed', 'Food']]);
    expect(await whole(app)).toEqual([[], []]);
  });
});
