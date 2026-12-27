import {
  type Book,
  type Category,
  type CategoryId,
  type FiledTouch,
  type LevelMovePlan,
  planLevelMove,
  touchedFilings,
  type UtcMillis,
} from '@/domain';
import { newId } from '@/shared/lib/new-id';

import type { ReadClient } from '../client/db-client';
import { listBooks } from '../repositories/books-repository';
import {
  categoryMergedSince,
  listCategories,
  listCategoryEntryFacts,
  reorderCategoriesStatements,
  restyleCategoryStatement,
  sameTree,
  sameUse,
  updateCategoryStatements,
} from '../repositories/categories-repository';
import { gatedUpsert } from '../repositories/merge-guard';
import { noNewRow } from '../repositories/restore-guards-rows';
import { getTaxEnabled } from '../repositories/settings-repository';
import { type SqlFragment, wherePart } from '../repositories/sql-fragment';
import { listTaxFilings } from '../repositories/tax-filings-repository';
import { saveKeys } from '../save/save-keys';
import type { UnaskedWrite } from './planned-write';

export interface SaveCategoryInput {
  category: Category;
  /**
   * True when the person changed the Kind in the form. Else a save without a level move does not
   * write it: a move or a switch that waited may have changed it since.
   */
  switchesKind: boolean;
  /** The main Category's Subcategories in their new order; null when not reordered. */
  subcategoryOrder: readonly CategoryId[] | null;
  /** The level move as the screen planned it; it is planned again from the stored rows. */
  move: LevelMovePlan | null;
}

/** A Kind switch that a filed return forbids: nothing of the save was written. */
export interface KindSwitchRefused {
  readonly kind: 'refused';
  /** The name as it is stored: a new name typed in the same save was not written either. */
  readonly storedName: string;
  readonly touch: FiledTouch;
  readonly books: readonly Book[];
  readonly taxOn: boolean;
}

export type SaveCategoryResult =
  | { readonly kind: 'saved' }
  | KindSwitchRefused
  /** Not written, and nothing thrown: a kept save is heard by nobody. */
  | { readonly kind: 'failed' };

/** What travels with a planned save inside the hook: it can be held back, so it is checked. */
interface Carried {
  /** True once this save was written, asked of the Categories as they are stored now. */
  readonly landed?: (stored: readonly Category[]) => boolean;
  /** When the save was pressed, also after it was planned again. */
  readonly pressedAt?: UtcMillis;
}

export type PlannedSave = SaveCategoryResult & Carried;
type CategoryWrite = UnaskedWrite<PlannedSave>;

const SAVED = { kind: 'saved' } as const;

/** Per open database and Category: its saves in the order pressed, without the refused and the failed. */
const pressed = new WeakMap<ReadClient, Map<CategoryId, readonly SaveCategoryInput[]>>();

/**
 * Kind switches that a level move of the same Category found written when it was planned. The move
 * can change the Kind again, so afterwards the rows no longer show that the switch was written.
 */
const seenWritten = new WeakSet<SaveCategoryInput>();

const sameLook = (a: Category, b: Category): boolean =>
  a.name === b.name && a.icon === b.icon && a.colour === b.colour;

/** The stored row is what a Kind switch without a level move writes. */
const showsSwitch = (row: Category, wanted: Category): boolean =>
  row.id === wanted.id &&
  row.parentId === wanted.parentId &&
  row.kind === wanted.kind &&
  sameLook(row, wanted);

const pressesOf = (client: ReadClient, id: CategoryId): readonly SaveCategoryInput[] =>
  pressed.get(client)?.get(id) ?? [];

/** The saves of the same Category pressed after this one. */
function newerThan(client: ReadClient, input: SaveCategoryInput): readonly SaveCategoryInput[] {
  const presses = pressesOf(client, input.category.id);
  return presses.slice(presses.indexOf(input) + 1);
}

function setPresses(client: ReadClient, id: CategoryId, presses: readonly SaveCategoryInput[]) {
  const categories = pressed.get(client) ?? new Map<CategoryId, readonly SaveCategoryInput[]>();
  pressed.set(client, categories);
  categories.set(id, presses);
}

export function notePress(client: ReadClient, input: SaveCategoryInput): void {
  const { id } = input.category;
  setPresses(client, id, [...pressesOf(client, id), input]);
}

/** The person is told that nothing of this save was changed: no other save may take from it or yield to it. */
export function forgetPress(client: ReadClient, input: SaveCategoryInput): void {
  const { id } = input.category;
  setPresses(
    client,
    id,
    pressesOf(client, id).filter((press) => press !== input),
  );
}

/**
 * True when a newer save took the place of this one, which then stays unwritten. Only a level move
 * writes the parent, and only a level move or a Kind switch writes the Kind.
 */
export function wasReplaced(client: ReadClient, input: SaveCategoryInput): boolean {
  const takesPlace = ({ move, switchesKind }: SaveCategoryInput) =>
    move !== null || (input.move === null && switchesKind);
  return newerThan(client, input).some(takesPlace);
}

/**
 * True when the Category was saved again after this Kind switch, without a Kind: its name, icon and
 * colour are the newer ones, and the switch must not write over them.
 */
export function wasRestyled(client: ReadClient, input: SaveCategoryInput): boolean {
  return input.move === null && newerThan(client, input).length > 0;
}

/** The stored Category stands where the switch put it, under its Kind, whatever its name is now. */
export const showsKind = (rows: readonly Category[], { category }: SaveCategoryInput): boolean =>
  rows.some(
    ({ id, parentId, kind }) =>
      id === category.id && parentId === category.parentId && kind === category.kind,
  );

/**
 * True once a level move from `from` to `to` was written (null: no main Category), when no newer move
 * was pressed. The Category can stand under a third one: an earlier move put it there, or its old
 * main Category was merged into that one, and this move is not written; or its new main Category was
 * merged into it after the move.
 */
export function levelMoveWritten(
  { id, from, to }: Record<'from' | 'to', CategoryId | null> & { readonly id: CategoryId },
  stored: readonly Category[],
): boolean {
  const stands = (main: CategoryId | null) => main === null || stored.some((c) => c.id === main);
  const category = stored.find((c) => c.id === id);
  if (category === undefined || category.parentId === from) return false;
  return category.parentId === to || !stands(to);
}

/**
 * Null when the Kind of the stored Category may change: no filed return forbids it, and no Category
 * merge was pressed after a change that was held back (`heldSince`, its press). What a merge brings
 * never changes side unasked, as a merge has no Undo.
 */
async function refusalOf(
  client: ReadClient,
  { id, name: storedName }: Category,
  heldSince: UtcMillis | undefined,
): Promise<Exclude<SaveCategoryResult, typeof SAVED> | null> {
  const [before, filings, books, categories, taxOn] = await Promise.all([
    listCategoryEntryFacts(client, id),
    listTaxFilings(client),
    listBooks(client),
    listCategories(client),
    getTaxEnabled(client),
  ]);
  // Nothing "after": under the other Kind, every one of these Entries changes side.
  const touch = touchedFilings({ before, after: [], filings, books, categories });
  if (touch) return { kind: 'refused', storedName, touch, books, taxOn };
  const merged = heldSince !== undefined && (await categoryMergedSince(client, heldSince));
  return merged ? { kind: 'failed' } : null;
}

/** Null when the Category is gone. */
async function planPlainSave(
  client: ReadClient,
  input: SaveCategoryInput,
  now: UtcMillis,
  heldSince?: UtcMillis,
): Promise<CategoryWrite | null> {
  const { category, switchesKind, subcategoryOrder } = input;
  const order = subcategoryOrder ? reorderCategoriesStatements([], [subcategoryOrder], now) : [];
  // Before all rows: an Entry or a save of the Category after this holds a switch back.
  const use = switchesKind ? await sameUse(client, category.id) : null;
  // Fresh, not from the screen, which can be behind what is stored.
  const rows = await listCategories(client);
  const stored = rows.find(({ id }) => id === category.id);
  if (stored === undefined) return null;
  if (!switchesKind) {
    const restyle = restyleCategoryStatement(category, now);
    return { key: saveKeys.category(category.id), statements: [restyle, ...order], result: SAVED };
  }
  const key = saveKeys.categoryKind(category.id);
  // A level move came between: its main Category gives it the Kind now.
  if (stored.parentId !== category.parentId)
    return { key, statements: [], result: { kind: 'failed' } };
  let guard = wherePart(sameTree(stored, rows), use);
  if (category.kind !== stored.kind) {
    // Read before the Entries and the filings: a filing saved after this holds the whole save back.
    guard = wherePart(guard, await noNewRow(client, 'tax_filings'));
    const refused = await refusalOf(client, stored, heldSince);
    if (refused) return { key, statements: [], result: refused };
  }
  const [row, ...subcategories] = updateCategoryStatements(category, now);
  return {
    key,
    // The row LAST: it raises the stamp that the guard of every statement asks for.
    statements: [...subcategories, ...order, ...(row ? [row] : [])].map((statement) =>
      gatedUpsert(statement, guard),
    ),
    result: {
      ...SAVED,
      pressedAt: heldSince ?? now,
      landed: (fresh) => seenWritten.has(input) || fresh.some((row) => showsSwitch(row, category)),
    },
  };
}

/** Null when the Category is gone; `failed` when the move does not fit the stored rows. */
async function planMoveSave(
  client: ReadClient,
  input: SaveCategoryInput,
  { category: { parentId, kind: kindOnMove } }: LevelMovePlan,
  now: UtcMillis,
  heldSince?: UtcMillis,
): Promise<CategoryWrite | null> {
  const { category: typed, subcategoryOrder } = input;
  const moves = await import('../repositories/category-level-move-statements');
  // Not full state, so it gets its own key and a later edit cannot replace it.
  const key = saveKeys.categoryKind(newId());
  const refuse: CategoryWrite = { key, statements: [], result: { kind: 'failed' } };
  // Before all rows: what is saved after this holds the whole move back.
  const unchanged = wherePart(
    await moves.levelMoveUnchanged(client),
    await sameUse(client, typed.id),
  );
  const rows = await listCategories(client);
  const stored = rows.find(({ id }) => id === typed.id);
  if (stored === undefined) return null;
  const presses = pressesOf(client, typed.id);
  for (const press of presses)
    if (press.move === null && press.switchesKind && showsSwitch(stored, press.category))
      seenWritten.add(press);
  // A name typed since then is the newest one, and the move must not write over it. But a Kind
  // switch that still waits can be refused, so its name is not taken: it writes that name itself.
  const { name, icon, colour } = (
    presses.findLast(
      (press) =>
        press === input ||
        press.move !== null ||
        !press.switchesKind ||
        press.category.kind === stored.kind,
    ) ?? input
  ).category;
  const category: Category = { ...typed, name, icon, colour };
  const plan = planLevelMove(
    { categoryId: typed.id, parentId },
    rows.map((row) => (row === stored ? { ...row, name } : row)),
  );
  const kind = plan.ok ? plan.value.category.kind : stored.kind;
  // The Kind the person saw or chose, never another one unasked.
  if (kind !== kindOnMove && kind !== category.kind) return refuse;
  if (!plan.ok) {
    // It stands there already (pressed twice): only its name, icon, colour and Kind are left.
    return plan.error === 'no-change'
      ? planPlainSave(client, { ...input, category }, now, heldSince)
      : refuse;
  }
  let guard: SqlFragment = unchanged;
  if (category.kind !== stored.kind) {
    // Read before the Entries and the filings: a filing saved after this holds the move back.
    guard = wherePart(unchanged, await noNewRow(client, 'tax_filings'));
    const refused = await refusalOf(client, stored, heldSince);
    if (refused) return { key, statements: [], result: refused };
  }
  const move = { id: typed.id, from: stored.parentId, to: parentId };
  // An earlier move can have put it there with an older name, so this one may still be unwritten.
  const second = presses.findIndex((press) => press.move !== null) < presses.indexOf(input);
  const asTyped = (rows: readonly Category[]) =>
    rows.some(
      (row) =>
        row.id === typed.id &&
        sameLook(row, category) &&
        (parentId !== null || row.kind === category.kind),
    );
  return {
    key,
    statements: await moves.levelMoveOnce(
      client,
      { plan: plan.value, category, subcategoryOrder },
      guard,
      now,
    ),
    result: {
      ...SAVED,
      pressedAt: heldSince ?? now,
      landed: (rows) =>
        levelMoveWritten(move, rows) &&
        (!second || pressesOf(client, typed.id).at(-1) !== input || asTyped(rows)),
    },
  };
}

/**
 * Plans the save from the stored rows. Null when the Category is gone. `heldSince`: the press of a
 * save that was held back and is planned again.
 */
export const planSave = (
  client: ReadClient,
  input: SaveCategoryInput,
  now: UtcMillis,
  heldSince?: UtcMillis,
): Promise<CategoryWrite | null> =>
  input.move
    ? planMoveSave(client, input, input.move, now, heldSince)
    : planPlainSave(client, input, now, heldSince);
