// Shared by the tests of a deleted ready-made Category that is picked again.
import type { CategoryId } from '@/domain';

import { openBinDatabase, writeBin } from '../testing/bin-fixture';

export const PETS = 'cat-pets' as CategoryId;
export const VET = 'cat-pets-vet' as CategoryId;

export const pickOf = (id: CategoryId) => ({
  hasBusinessBook: false,
  categoryIds: id === PETS ? [PETS] : [],
  subcategoryIds: id === VET ? [VET] : [],
  customSubIds: id === VET ? { [VET]: 'own-vet' as CategoryId } : {},
});

/** A person with no Categories yet, so that everything ready-made is offered. */
export async function openEmpty() {
  const database = await openBinDatabase();
  await writeBin(database, [{ sql: 'DELETE FROM categories', params: [] }]);
  return database;
}
