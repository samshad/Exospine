// @vitest-environment jsdom
import { within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  applyFilter,
  changeMarch,
  cleanUp,
  dialog,
  filedMarch,
  filing,
  keptInDatabase,
  marchSeed,
  MARK_Q1,
  openQ1,
  press,
  setUp,
  tickBox,
} from './helpers/filed-figures-screen';
import { closed, markButton, open, refresh, report, settle } from './helpers/tax-filing-screen';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(setUp);
afterEach(cleanUp);

const AT_120 = 'Kept with this filing: Net tax $120.00 CAD';
const KEEP_134 = "Keep today's figures: net tax $134.00 CAD";
const figures = (collected: number, income = 100000) =>
  `[{"currency":"CAD","collected":${String(collected)},"paid":0,"income":${String(income)},"expenses":0}]`;

describe('the figures a period was filed with', () => {
  it('still read after a March invoice changes the period', async () => {
    const app = open(openQ1, { only: marchSeed() });
    await app.user.click(await markButton(MARK_Q1));
    expect(dialog().getByText(AT_120)).toBeVisible();
    await press(app, 'Mark Filed');
    await closed();
    expect(await keptInDatabase(app)).toEqual([figures(12000)]);
    const before = await filing();
    expect(before.getByText('Net tax: filed $120.00 CAD')).toBeVisible();
    expect(before.queryByText(/Tax collected/)).toBeNull();

    await changeMarch(app);

    const after = await filing();
    expect(after.getByText('Net tax: filed $120.00 CAD, now $134.00 CAD')).toBeVisible();
    expect(after.getByText('Tax collected: filed $120.00 CAD, now $134.00 CAD')).toBeVisible();
  });

  it('are those the window shows, also when an Entry changes while it is open', async () => {
    const app = open(openQ1, { only: marchSeed() });
    await app.user.click(await markButton(MARK_Q1));
    await changeMarch(app);
    expect(dialog().getByText(AT_120)).toBeVisible();
    await press(app, 'Mark Filed');
    await closed();
    expect(await keptInDatabase(app)).toEqual([figures(12000)]);
  });

  it('are still those after a save that failed is pressed again', async () => {
    const app = open(openQ1, { only: marchSeed() });
    await app.user.click(await markButton(MARK_Q1));
    await app.run(`CREATE TRIGGER no_filing BEFORE INSERT ON tax_filings
      BEGIN SELECT RAISE(ABORT, 'storage full'); END`);
    await press(app, 'Mark Filed');
    await settle();
    await changeMarch(app);
    await app.run('DROP TRIGGER no_filing');
    await press(app, 'Mark Filed');
    await closed();
    expect(await keptInDatabase(app)).toEqual([figures(12000)]);
  });

  it('are left out of the window and the page when too large, and nothing is kept', async () => {
    const app = open(openQ1, { only: marchSeed({ amount: 9_000_000_000_000_000 }, 2) });
    await app.user.click(await markButton(MARK_Q1));
    expect(dialog().getByText('These figures are too large to keep.')).toBeVisible();
    await press(app, 'Mark Filed');
    await closed();
    expect(await keptInDatabase(app)).toEqual([null]);
    const own = await filing();
    expect(own.queryByText(/Net tax/)).toBeNull();
    await app.user.click(own.getByRole('button', { name: /^Edit Filing/ }));
    expect(dialog().queryByRole('checkbox')).toBeNull();
  });
});

describe('"Keep today’s figures"', () => {
  it('is not offered while the figures are the same', async () => {
    const app = await filedMarch();
    await app.user.click((await filing()).getByRole('button', { name: /^Edit Filing/ }));
    expect(dialog().queryByRole('checkbox')).toBeNull();
  });

  it('is offered unticked, and unticked the save leaves the kept figures', async () => {
    const app = await filedMarch();
    await changeMarch(app);
    await app.user.click((await filing()).getByRole('button', { name: /^Edit Filing/ }));
    expect(tickBox(KEEP_134)).not.toBeChecked();
    await press(app, 'Save Changes');
    await closed();
    expect(await keptInDatabase(app)).toEqual([figures(12000)]);
  });

  it('keeps, once ticked, the figures the window shows', async () => {
    const app = await filedMarch();
    await changeMarch(app);
    await app.user.click((await filing()).getByRole('button', { name: /^Edit Filing/ }));
    await app.user.click(tickBox(KEEP_134));
    await changeMarch(app, 15000);
    expect(tickBox(KEEP_134)).toBeChecked();
    await press(app, 'Save Changes');
    await closed();
    expect(await keptInDatabase(app)).toEqual([figures(13400)]);
  });

  it('keeps the same figures when a failed save is pressed again', async () => {
    const app = await filedMarch();
    await changeMarch(app);
    await app.user.click((await filing()).getByRole('button', { name: /^Edit Filing/ }));
    await app.user.click(tickBox(KEEP_134));
    await app.run(`CREATE TRIGGER no_edit BEFORE UPDATE ON tax_filings
      BEGIN SELECT RAISE(ABORT, 'storage full'); END`);
    await press(app, 'Save Changes');
    await settle();
    await changeMarch(app, 15000);
    await app.run('DROP TRIGGER no_edit');
    await press(app, 'Save Changes');
    await closed();
    expect(await keptInDatabase(app)).toEqual([figures(13400)]);
  });

  it('is offered for a filing from before, which shows no figure line', async () => {
    const app = await filedMarch();
    await app.run('UPDATE tax_filings SET filed_figures = NULL');
    await refresh();
    const own = await filing();
    expect(own.queryByText(/Net tax/)).toBeNull();
    await app.user.click(own.getByRole('button', { name: /^Edit Filing/ }));
    expect(tickBox("Keep today's figures: net tax $120.00 CAD")).not.toBeChecked();
  });

  it('shows no "now" and no tick box while Filters are on', async () => {
    const app = await filedMarch();
    await changeMarch(app);
    await applyFilter(app, 'Business Chequing');
    expect(await within(await report()).findByText('1 extra filter on')).toBeVisible();
    const own = await filing();
    expect(own.getByText('Net tax: filed $120.00 CAD')).toBeVisible();
    expect(own.queryByText(/now/)).toBeNull();
    await app.user.click(own.getByRole('button', { name: /^Edit Filing/ }));
    expect(dialog().queryByRole('checkbox')).toBeNull();
  });
});
