/** A rename that gives the Category the very stamp the held-back level move would have given it (#738). */
import { utcMillis } from '@/domain';
import { afterEach, expect, it, vi } from 'vitest';

import { updateCategoryStatements } from '../repositories/categories-repository';
import { binEntry, binned } from '../testing/bin-fixture';
import { BANK, FEES } from './kind-switch-setup';
import { FOOD, openLevelMove } from './level-move-race-setup';

const NOW = 50_000;

afterEach(() => {
  vi.useRealTimers();
});

it('writes no part of the move when a rename in the same millisecond held it back', async () => {
  const app = await openLevelMove();
  await binned(app.database, binEntry('old', { categoryId: FEES.id, subcategoryId: BANK.id }));
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  let renamed: Awaited<ReturnType<typeof app.rows>> = [];
  let after: typeof renamed = [];
  app.disk.write = async (...write) => {
    app.disk.write = app.works;
    await app.works(updateCategoryStatements({ ...BANK, name: 'Bank fees' }, utcMillis(NOW)));
    renamed = await app.rows();
    await app.works(...write);
    after = await app.rows();
  };

  await app.move(FOOD.id);

  expect(renamed[0]).toContainEqual(expect.objectContaining({ id: BANK.id, updated_at: NOW }));
  expect(after).toEqual(renamed);
  // The new plan then moved it.
  expect(await app.place()).toMatchObject({ parent_id: FOOD.id });
  expect(await app.brokenPairs()).toEqual([]);
});
