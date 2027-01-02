/** A person with the old 12, the "Add" hook of Suggested Categories, and storage that can fail. */
import { type Category, type CategoryId } from '@/domain';
import { suggestions } from '@/domain/categories/ready-made/suggestions';
import { act, renderHook } from '@testing-library/react';
import { expect } from 'vitest';

import type { Statement } from '../client/db-client';
import {
  type AddSuggestedCategoriesInput,
  useAddSuggestedCategories,
} from '../hooks/use-add-suggested-categories';
import { listCategories } from '../repositories/categories-repository';
import { openBinDatabase, writeBin } from '../testing/bin-fixture';
import { categorySeed, testCategory } from '../testing/catalog-fixtures';
import { failReads } from '../testing/fail-reads';
import { createMemoryClient } from '../testing/memory-client';
import { wrapperFor } from '../testing/query-wrapper';

export const cid = (id: string) => id as CategoryId;

export const own = (key: string, name: string, over: Partial<Category> = {}) =>
  testCategory({ id: cid(key), name, ...over });

export const TRAVEL_SUBS = [
  'Flights',
  'Hotel or rental stay',
  'Package trip or cruise',
  'Train or bus trip',
  'Car rental',
  'Food on a trip',
  'Tours and activities',
  'Travel insurance',
  'Passport and visa',
];

/** What one press sends: the ticked ids, and one random id for each ticked Subcategory. */
export function press(
  categoryIds: readonly string[],
  subcategoryIds: readonly string[],
  actionId = 'press-1',
): AddSuggestedCategoriesInput {
  return {
    actionId,
    hasBusinessBook: false,
    categoryIds: categoryIds.map(cid),
    subcategoryIds: subcategoryIds.map(cid),
    customSubIds: Object.fromEntries(subcategoryIds.map((sub) => [sub, cid(`random-${sub}`)])),
  };
}

export const TRAVEL = press(
  ['cat-travel'],
  ['cat-travel-flights', 'cat-travel-car-rental', 'cat-travel-passport-and-visa'],
);
export const TRAVEL_PICKED = ['Flights', 'Car rental', 'Passport and visa'];
export const ALL_TRAVEL = press(
  ['cat-travel'],
  [
    'flights',
    'hotel-or-rental-stay',
    'package-trip-or-cruise',
    'train-or-bus-trip',
    'car-rental',
    'food-on-a-trip',
    'tours-and-activities',
    'travel-insurance',
    'passport-and-visa',
  ].map((sub) => `cat-travel-${sub}`),
);
/** "Vet" goes into the person's own "Pets"; "Travel" is new. */
export const VET_AND_TRAVEL = press(
  ['cat-pets', 'cat-travel'],
  ['cat-pets-vet', 'cat-travel-flights'],
);
export const MY_PETS = own('my-pets', 'Pets');
export const DROP_MY_PETS = [{ sql: "DELETE FROM categories WHERE id = 'my-pets'", params: [] }];
/** "Travel" was deleted once, on a Device whose clock was far ahead. */
export const TRAVEL_DELETE_MARKER = {
  sql: `INSERT INTO delete_markers (id, table_name, row_id, deleted_at, created_at, updated_at)
    VALUES ('m1', 'categories', 'cat-travel', 9000000000000, 1, 1)`,
  params: [],
};
export const ids = (rows: readonly { id: string }[]) => rows.map((row) => row.id);

export async function openSuggest(
  categories: readonly Category[] = [],
  ...seed: readonly Statement[]
) {
  const storage = await createMemoryClient();
  const database = await openBinDatabase(() => Promise.resolve(storage));
  await writeBin(database, [...categorySeed(categories), ...seed]);
  const works = storage.transaction.bind(storage);
  let readsWork: () => void = () => undefined;
  /** What storage does with a write: `works` runs it. */
  const disk = { write: works };
  storage.transaction = (statements, ...rest) => disk.write(statements, ...rest);

  const open = () =>
    renderHook(() => useAddSuggestedCategories(), { wrapper: wrapperFor(database) }).result;
  let page = open();

  const all = () => listCategories(storage);
  const named = async (name: string) => (await all()).filter((row) => row.name === name);
  /** The names under one Category, as the list shows them. */
  const subsOf = async (parentId: string) =>
    (await all()).filter((row) => row.parentId === parentId).map((row) => row.name);

  return {
    database,
    storage,
    disk,
    works,
    all,
    named,
    subsOf,
    /** The ids of what the page offers now. */
    offered: async () =>
      suggestions(await all(), { hasBusinessBook: false }).map((one) => one.category.id),
    add: (input: AddSuggestedCategoriesInput) => act(() => page.current.mutateAsync(input)),
    /** Back, then the page opened again. */
    reopen: () => {
      page = open();
    },
    /** Pressed while storage refuses writes. */
    refused: async (input: AddSuggestedCategoriesInput) => {
      disk.write = () => Promise.reject(new Error('disk full'));
      await act(() => expect(page.current.mutateAsync(input)).rejects.toThrow('Not saved yet'));
      disk.write = works;
    },
    /** The write lands, but its answer never comes. */
    answerLost: async (input: AddSuggestedCategoriesInput) => {
      disk.write = async (...write) => {
        disk.write = works;
        await works(...write);
        throw new Error('answer lost');
      };
      await act(() => expect(page.current.mutateAsync(input)).rejects.toThrow('Not saved yet'));
    },
    /** The write lands, and every read after it fails. */
    checkFails: () => {
      disk.write = async (...write) => {
        disk.write = works;
        await works(...write);
        readsWork = failReads(database.client, '', 99);
      };
    },
    readsWork: () => {
      readsWork();
    },
    /** Another tab writes after this press has read, and before its write lands. */
    meanwhile: (other: readonly Statement[]) => {
      disk.write = async (...write) => {
        disk.write = works;
        await works(other);
        return works(...write);
      };
    },
    storageBack: () =>
      act(async () => {
        await database.tracker.flush();
        await database.tracker.settle(5000);
        expect(database.tracker.getState().unsavedCount).toBe(0);
      }),
  };
}
