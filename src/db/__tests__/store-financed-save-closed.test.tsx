import { describe, expect, it } from 'vitest';

import { byHand, financedLoan, fromRate, openSaveApp } from './store-financed-save-setup';

/** A created Loan, and an edit of its tax that the storage refused and the tracker keeps. */
async function held() {
  const app = await openSaveApp();
  await app.create(financedLoan(), fromRate());
  app.disk.failing = true;
  await expect(app.save(financedLoan(), byHand(10000))).rejects.toThrow('Not saved yet');
  app.disk.writes = 0;
  return app;
}

describe('a held tax save when this tab ends (#710)', () => {
  it('is written once by the last try of "Use here"', async () => {
    const app = await held();
    app.disk.failing = false;
    await app.handOver();
    expect(await app.start()).toMatchObject({ tax_amount: 10000 });
    await app.tracker.flush();
    expect(app.disk.writes).toBe(1);
    expect(await app.start()).toMatchObject({ tax_amount: 10000 });
  });

  it('is not written later once "Use here" gave it up', async () => {
    const app = await held();
    await app.handOver();
    app.disk.failing = false;
    await app.tracker.flush();
    expect(app.disk.writes).toBe(0);
    expect(await app.start()).toMatchObject({ tax_amount: 15000 });
  });

  it('is not written when the app is opened again, which tells of one lost change', async () => {
    const app = await held();
    await app.closeTab();
    app.disk.failing = false;
    const again = await app.reopen();
    if (again.kind !== 'ready') throw new Error(again.kind);
    expect(again.database.tracker.getState().lostFromLastSession).toBe(1);
    await again.database.tracker.flush();
    expect(app.disk.writes).toBe(0);
    expect(await app.start()).toMatchObject({ tax_amount: 15000 });
  });
});
