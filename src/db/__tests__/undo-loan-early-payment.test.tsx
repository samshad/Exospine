import type { CivilDate } from '@/domain';
import { describe, expect, it } from 'vitest';

import { lent, openLoanApp, paid } from './undo-loan-setup';

describe('a payment dated before the lend row that is left', () => {
  const more = lent('more', 20000, { occurredOn: '2026-12-10' as CivilDate });
  const early = paid('early', 10000, { occurredOn: '2026-12-05' as CivilDate });

  /** The start row is deleted and stays deleted; then the payment of 100.00 is deleted. */
  async function paymentDeleted() {
    const app = await openLoanApp([more, early]);
    await app.removeAs('first', lent('start', 100000));
    await app.remove(early);
    return app;
  }

  it('comes back with an Undo', async () => {
    const app = await paymentDeleted();
    await app.undo();
    expect(await app.entries()).toEqual(['early', 'more']);
    expect(await app.bin()).toEqual(['start']);
  });

  it('is still refused by Undo when it pays too much', async () => {
    const app = await paymentDeleted();
    await app.add(paid('new', 15000, { occurredOn: '2026-12-11' as CivilDate }));
    const before = await app.stored();
    await expect(app.undo()).rejects.toMatchObject({ refusal: 'above-limit', items: 1 });
    expect(await app.stored()).toEqual(before);
  });

  it('is still refused by Restore and Restore all', async () => {
    const app = await paymentDeleted();
    const before = await app.stored();
    expect(await app.restoreAll()).toEqual({ restored: 0, kept: 1 });
    expect(await app.restoreOne('early')).toEqual({
      kind: 'refused',
      check: { kind: 'loan-refused', reason: 'before-start' },
    });
    expect(await app.stored()).toEqual(before);
  });
});
