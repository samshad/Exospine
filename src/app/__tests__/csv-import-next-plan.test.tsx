import { screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BANK_FILE, openImport } from './helpers/import-twice';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

const HEAD = 'id,account,amount,currency,date,kind,direction,status,title';
/** Two files that share the row `x2`, both on an Account that is not there yet. */
const FIRST = [
  HEAD,
  'x1,Visa,-900.00,CAD,2026-12-01,standard,outflow,posted,Rent',
  'x2,Visa,-60.00,CAD,2026-12-02,standard,outflow,posted,Fuel',
];
const OVERLAP = [
  HEAD,
  'x2,Visa,-60.00,CAD,2026-12-02,standard,outflow,posted,Fuel',
  'x3,Visa,-30.00,CAD,2026-12-05,standard,outflow,posted,Groceries',
];
const OTHER = {
  sql: `INSERT INTO entries (id, occurred_on, kind, direction, status, amount, currency, title, created_at, updated_at)
        VALUES (?, '2026-12-03', 'standard', 'outflow', 'posted', 500, 'CAD', 'Coffee', 1, 1)`,
  params: ['coffee'],
};
const DELETE_CASH = [
  {
    sql: `INSERT INTO delete_markers (id, table_name, row_id, deleted_at, created_at, updated_at)
      SELECT 'm-cash', 'accounts', id, 0, 0, 0 FROM accounts WHERE name = 'Cash'`,
  },
  { sql: "DELETE FROM accounts WHERE name = 'Cash'" },
];
const ON_CASH = [HEAD, 'x1,Cash,-900.00,CAD,2026-12-01,standard,outflow,posted,Rent'];

type App = Awaited<ReturnType<typeof openImport>>;

/** `file` was confirmed and kept, and so was a change that storage goes on refusing. */
async function keptBesideAnother(file: readonly string[]) {
  const app = await openImport();
  await app.pick(file);
  app.refuse();
  await app.confirm();
  await app.write('other', OTHER);
  expect(app.unsaved()).toBe(2);
  return app;
}

async function expectNewPlanOfOverlap(app: App) {
  await waitFor(() => {
    expect(app.confirmButton()).toBeEnabled();
  });
  // The first moment that Confirm is on: the row of the first file is known by then.
  expect(screen.getByTestId('count-already-present')).toHaveTextContent('1');
  await app.confirm();
  await app.wait30s();
  await app.done(1, 1);
  expect(await app.titles()).toEqual(['Fuel', 'Groceries', 'Rent']);
  expect(await app.query("SELECT name FROM accounts WHERE name = 'Visa'")).toHaveLength(1);
}

describe('The plan after a held CSV import settled (#700)', () => {
  it('the first file lands: Confirm of the second waits for the new read', async () => {
    const app = await openImport();
    await app.pick(FIRST);
    app.refuse();
    await app.confirm();
    await app.user.click(await app.button('Choose another file'));
    await app.pick(OVERLAP, 'second.csv');
    app.work();
    app.slowReads('SELECT id FROM entries', 2_000);
    await app.wait30s();
    await expectNewPlanOfOverlap(app);
  }, 30_000);

  it('the same while another change is still not saved', async () => {
    const app = await keptBesideAnother(FIRST);
    await app.user.click(await app.button('Choose another file'));
    await app.pick(OVERLAP, 'second.csv');
    app.refuseOnly('coffee');
    await app.wait30s();
    expect(app.unsaved()).toBe(1);
    await expectNewPlanOfOverlap(app);
  }, 30_000);

  it('refused late, on a page that did not send it: a new plan, and the reason', async () => {
    const app = await keptBesideAnother(ON_CASH);
    await app.go('/settings');
    await app.go('/settings/data-backup/import');
    await app.pick(ON_CASH);
    await app.meanwhile(DELETE_CASH);
    app.refuseOnly('coffee');
    app.slowReads('FROM accounts', 2_000);
    await app.wait30s();
    await waitFor(() => {
      expect(app.confirmButton()).toBeEnabled();
    });
    expect(screen.getByRole('combobox', { name: 'Account mapping for Cash' })).toHaveTextContent(
      'Create new Account: Cash',
    );
    expect(screen.getByText(/Not saved: Rent.*Its account no longer exists/)).toBeVisible();
    expect(await app.titles()).toEqual([]);
  }, 30_000);

  it('says nothing of "not saved" while the import is on its way for the first time', async () => {
    const app = await openImport();
    await app.pick(BANK_FILE);
    const open = app.hold();
    await app.confirm();
    expect(app.confirmButton()).toBeDisabled();
    expect(app.keptLine()).not.toBeInTheDocument();
    open();
    await app.done(2);
  }, 30_000);

  it('a choice changed while it waits does not change what was stored or its counts', async () => {
    const app = await openImport();
    await app.pick(FIRST);
    app.refuse();
    await app.confirm();
    await app.expectHeld();
    await app.user.click(screen.getByRole('combobox', { name: 'Account mapping for Visa' }));
    await app.user.click(await screen.findByRole('option', { name: /^Cash/ }));
    app.work();
    await app.wait30s();
    await app.done(2);
    expect(
      await app.query(
        'SELECT DISTINCT a.name FROM entries e JOIN accounts a ON a.id = e.account_id',
      ),
    ).toEqual([{ name: 'Visa' }]);
  }, 30_000);
});
