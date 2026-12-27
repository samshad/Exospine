/** #702: the questions the hook gives. */
import type { CivilDate } from '@/domain';
import { waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { CHQ, D20, openAnswers, SAV } from './counted-answer-setup';
import { figures, open, watchWrites } from './counted-questions-setup';

describe('the questions', () => {
  it('ten older Entries in a row: one question, its figure moves', async () => {
    const app = await openAnswers();
    const view = open(app);
    await view.settled();
    for (let n = 1; n <= 10; n += 1) {
      await app.older(CHQ, 100);
      await view.refresh();
      expect(figures(view)).toEqual([[CHQ, 9000, 9000 - 100 * n]]);
    }
  });

  it('Undo takes it away, and nothing is written for it', async () => {
    const app = await openAnswers();
    const older = await app.older();
    const writes = watchWrites(app);
    const view = open(app);
    await waitFor(() => {
      expect(view.result.current).toHaveLength(1);
    });
    await app.remove(older);
    await view.refresh();
    expect(view.result.current).toEqual([]);
    expect(writes()).toBe(0);
  });

  it('read again as after a reload: still there', async () => {
    const app = await openAnswers();
    await app.older();
    const first = open(app);
    await waitFor(() => {
      expect(first.result.current).toHaveLength(1);
    });
    first.unmount();
    const again = open(app);
    await waitFor(() => {
      expect(figures(again)).toEqual([[CHQ, 9000, 8500]]);
    });
  });

  it('after midnight a count dated today still holds', async () => {
    const app = await openAnswers();
    await app.older();
    const view = open(app);
    await waitFor(() => {
      expect(view.result.current).toHaveLength(1);
    });
    view.rerender('2026-12-27' as CivilDate);
    // The question stays while the new day is read.
    expect(view.result.current).toHaveLength(1);
    await view.settled();
    expect(figures(view)).toEqual([[CHQ, 9000, 8500]]);
  });

  it('a count dated tomorrow starts to count without a question', async () => {
    const app = await openAnswers();
    await app.older();
    await app.client.transaction([
      { sql: "UPDATE entries SET occurred_on = '2026-12-27' WHERE id = 'fix2'" },
    ]);
    const view = open(app);
    await view.settled();
    await app.client.transaction([
      { sql: "UPDATE entries SET occurred_on = '2026-12-28' WHERE kind = 'balance-correction'" },
    ]);
    await view.refresh();
    view.rerender('2026-12-28' as CivilDate);
    await view.settled();
    expect(view.result.current).toEqual([]);
    expect((await app.stored()).get(CHQ)?.date).toBe('2026-12-28');
  });

  it('a Transfer between two counted Accounts asks twice; one answer leaves the other', async () => {
    const app = await openAnswers();
    await app.add(app.make(700, D20, { accountId: CHQ }));
    await app.add(app.make(700, D20, { accountId: SAV, direction: 'inflow' }));
    const view = open(app);
    await waitFor(() => {
      expect(view.result.current).toHaveLength(2);
    });
    const [chq] = view.result.current;
    if (!chq) throw new Error('nothing to ask');
    await app.accept(app.acceptInput(chq));
    await view.refresh();
    expect(figures(view)).toEqual([[SAV, 9000, 9700]]);
  });

  it('"Use new balance", then one more older Entry: asked again', async () => {
    const app = await openAnswers();
    await app.older();
    await app.accept(app.acceptInput(await app.question()));
    const view = open(app);
    await view.settled();
    expect(view.result.current).toEqual([]);
    await app.older(CHQ, 200);
    await view.refresh();
    expect(figures(view)).toEqual([[CHQ, 8500, 8300]]);
  });

  it('the first count of an Account, then an older Entry: asked', async () => {
    const app = await openAnswers();
    await app.client.transaction([{ sql: 'DELETE FROM device_preferences' }]);
    const view = open(app);
    await view.settled();
    expect((await app.stored()).size).toBe(2);
    await app.older();
    await view.refresh();
    expect(figures(view)).toEqual([[CHQ, 9000, 8500]]);
  });
});
