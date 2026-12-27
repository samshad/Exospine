import { screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BANK_FILE, ID_FILE, openImport, SECOND_FILE } from './helpers/import-twice';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

const ONCE = ['Fuel', 'Rent'];
const OTHER = {
  sql: `INSERT INTO entries (id, occurred_on, kind, direction, status, amount, currency, title, created_at, updated_at)
        VALUES ('other', '2026-12-03', 'standard', 'outflow', 'posted', 500, 'CAD', 'Coffee', 1, 1)`,
};

/** The first Confirm was kept. */
async function kept(file: readonly string[] = BANK_FILE) {
  const app = await openImport();
  await app.pick(file);
  app.refuse();
  await app.confirm();
  await app.expectHeld();
  return app;
}

describe('A kept CSV import cannot be confirmed again (#700)', () => {
  it('1: while the first is still kept', async () => {
    const app = await kept();
    app.work();
    await app.wait30s();
    await app.done(2);
    expect(await app.titles()).toEqual(ONCE);
    expect(app.unsaved()).toBe(0);
  }, 30_000);

  it('2a: after the first landed late, plan unchanged', async () => {
    const app = await kept();
    app.work();
    await app.wait30s();
    await app.done(2);
    await app.write('other', OTHER);
    await app.wait30s();
    await app.wait30s();
    expect(app.unsaved()).toBe(0);
    expect(await app.titles()).toEqual(['Coffee', ...ONCE]);
  }, 30_000);

  it('2b: after the first landed late and the person came back to the window', async () => {
    const app = await kept();
    app.work();
    await app.wait30s();
    await app.lookAgain();
    await app.done(2);
    expect(await app.titles()).toEqual(ONCE);
  }, 30_000);

  it('3a: a file with ids, landed late, plan unchanged', async () => {
    const app = await kept(ID_FILE);
    app.work();
    await app.wait30s();
    await app.done(2);
    expect(app.unsaved()).toBe(0);
    expect(await app.titles()).toEqual(ONCE);
  }, 30_000);

  it('3b: a file with ids, landed late, looked again', async () => {
    const app = await kept(ID_FILE);
    app.work();
    await app.wait30s();
    await app.lookAgain();
    await app.done(2);
    expect(await app.titles()).toEqual(ONCE);
  }, 30_000);

  it('4: another Entry is saved and read while the first is still kept', async () => {
    const app = await kept();
    await app.meanwhile([OTHER]);
    await app.lookAgain();
    await app.expectHeld();
    app.work();
    await app.wait30s();
    await app.done(2);
    expect(await app.titles()).toEqual(['Coffee', ...ONCE]);
    expect(app.unsaved()).toBe(0);
  }, 30_000);

  it('5: the retry of the first is on its way, with a new plan', async () => {
    const app = await kept();
    await app.lookAgain();
    const open = app.hold();
    await app.wait30s();
    expect(app.confirmButton()).toBeDisabled();
    open();
    await app.settle();
    await app.done(2);
    expect(await app.titles()).toEqual(ONCE);
  }, 30_000);

  it('5b: the retry of the first is on its way, plan unchanged', async () => {
    const app = await kept();
    const open = app.hold();
    await app.wait30s();
    expect(app.confirmButton()).toBeDisabled();
    open();
    await app.settle();
    await app.write('other', OTHER);
    await app.wait30s();
    await app.wait30s();
    expect(await app.titles()).toEqual(['Coffee', ...ONCE]);
    expect(app.unsaved()).toBe(0);
  }, 30_000);

  it('6: another file cannot be confirmed while the first is still kept', async () => {
    const app = await kept();
    await app.user.click(await app.button('Choose another file'));
    await app.pick(SECOND_FILE, 'second.csv');
    await app.expectHeld();
    app.work();
    await app.wait30s();
    // The first landed: the second stays on its own step, and can be confirmed now.
    expect(screen.getByRole('heading', { name: 'Import Check' })).toBeVisible();
    await waitFor(() => {
      expect(app.confirmButton()).toBeEnabled();
    });
    expect(app.keptLine()).not.toBeInTheDocument();
    await app.confirm();
    await app.done(1);
    expect(await app.titles()).toEqual(['Fuel', 'Groceries', 'Rent']);
  }, 30_000);

  it('left the page and came back with the same file, downloaded again', async () => {
    const app = await kept();
    await app.go('/settings');
    await app.go('/settings/data-backup/import');
    await app.pick(BANK_FILE, 'statement (1).csv');
    await app.expectHeld();
    app.work();
    await app.wait30s();
    await app.done(2);
    expect(await app.titles()).toEqual(ONCE);
  }, 30_000);

  it('the rows were imported and deleted: the same bank file can be imported again', async () => {
    const app = await openImport();
    await app.pick(BANK_FILE);
    await app.confirm();
    await app.done(2);
    await app.meanwhile([{ sql: 'DELETE FROM entries' }]);
    await app.lookAgain();
    await app.user.click(await app.button('Import another file'));
    await app.pick(BANK_FILE);
    await app.confirm();
    await app.done(2);
    expect(await app.titles()).toEqual(ONCE);
  }, 30_000);
});
