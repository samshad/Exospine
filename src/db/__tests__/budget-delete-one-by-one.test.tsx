/** A Budget delete while the waiting name and limit reach storage one at a time (#700). */
import { act } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { type DeleteApp, first, open } from './budget-delete-waits-setup';

/** The next write of a Category Limit fails, once. */
function failNextLimit(app: DeleteApp) {
  const write = app.db.transaction.bind(app.db);
  app.db.transaction = async (statements) => {
    if (statements[0]?.sql.includes('INTO budget_category_limits')) {
      app.db.transaction = write;
      throw new Error('disk busy');
    }
    await write(statements);
  };
}

describe('a waiting name and a waiting limit that land one by one', () => {
  it('says "Not deleted", loses nothing, and the next press deletes both', async () => {
    const app = await open();
    await app.keep(() => app.rename('Travel'));
    await app.keep(() => app.setLimit(first.id, 900));
    failNextLimit(app);
    await act(async () => {
      await expect(app.remove()).rejects.toThrow('Not deleted');
    });
    const left = [
      ['c-1', 900],
      ['c-2', 100],
    ];
    expect(await app.live()).toEqual({ names: ['Travel'], limits: left });
    expect(await app.bin()).toEqual([]);
    await app.deleted();
    expect(await app.bin()).toEqual([{ name: 'Travel', limits: left, manual: ['e-1'] }]);
  });
});
