import { act } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { byHand, financedLoan, fromRate, openSaveApp } from './store-financed-save-setup';

async function created() {
  const app = await openSaveApp();
  await app.create(financedLoan(), fromRate());
  return app;
}

/** The press of a save that the tracker keeps: it rejects with "Not saved yet". */
const kept = (press: () => Promise<unknown>) => expect(press()).rejects.toThrow('Not saved yet');

const retry = (app: Awaited<ReturnType<typeof created>>) => act(() => app.tracker.flush());

describe('a save of the tax alone that is held back (#710)', () => {
  it('is written once when the storage recovers', async () => {
    const app = await created();
    app.disk.failing = true;
    await kept(() => app.save(financedLoan(), byHand(10000)));
    expect(await app.start()).toMatchObject({ tax_amount: 15000 });

    app.disk.failing = false;
    await retry(app);
    expect(await app.start()).toMatchObject({ tax_amount: 10000, tax_is_manual: 1 });
    expect(app.late).toEqual([{ kind: 'saved' }]);
    expect(app.tracker.getState().unsavedCount).toBe(0);
  });

  it('keeps the tax when the answer is lost', async () => {
    const app = await created();
    app.disk.loseAnswer = true;
    await kept(() => app.save(financedLoan(), byHand(10000)));
    await retry(app);
    expect(await app.start()).toMatchObject({ tax_amount: 10000 });
    expect(app.late).toEqual([{ kind: 'saved' }]);
  });

  it('is not undone by a second press in the open dialog', async () => {
    const app = await created();
    app.disk.failing = true;
    await kept(() => app.save(financedLoan(), byHand(10000)));
    await kept(() => app.save(financedLoan(), byHand(12000)));
    app.disk.failing = false;
    await retry(app);
    expect(await app.start()).toMatchObject({ tax_amount: 12000 });
  });

  it('is not told as saved when the Loan moved in the list meanwhile', async () => {
    const app = await created();
    app.disk.failing = true;
    await kept(() => app.save(financedLoan(), byHand(10000)));
    // Another tab drags the Loan: only its place and its stamp change.
    await app.client.transaction([
      { sql: 'UPDATE loans SET sort_order = 5, updated_at = updated_at + 1', params: [] },
    ]);
    app.disk.failing = false;
    await retry(app);
    expect(await app.start()).toMatchObject({ tax_amount: 15000 });
    expect(app.late).toEqual([{ kind: 'refused', refusal: { reason: 'changed' } }]);
  });
});
