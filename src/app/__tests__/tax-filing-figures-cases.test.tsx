// @vitest-environment jsdom
import { entrySeed } from '@/db/testing';
import type { CivilDate, CurrencyCode, FiledFigure, MinorUnits } from '@/domain';
import { within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  applyFilter,
  cleanUp,
  dialog,
  filing,
  keptInDatabase,
  MARK_Q1,
  marchSeed,
  openQ1,
  press,
  setUp,
  tickBox,
} from './helpers/filed-figures-screen';
import { custom } from './helpers/custom-currency';
import { purchase, sale, taxSeed } from './helpers/tax-entry-seed';
import {
  closed,
  filed,
  markButton,
  open,
  refresh,
  report,
  section,
} from './helpers/tax-filing-screen';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(setUp);
afterEach(cleanUp);

const march = { occurredOn: '2026-03-10' as CivilDate };
const figure = (currency: string, collected: number): FiledFigure => ({
  currency: currency as CurrencyCode,
  collected: collected as MinorUnits,
  paid: 0 as MinorUnits,
  income: 0 as MinorUnits,
  expenses: 0 as MinorUnits,
});
/** One month of Q1, so a row under "Other filings in this period". */
const january = (figures: FiledFigure[] | null) =>
  filed('jan', '2026-01-01', '2026-01-31', { filedFigures: figures });
const february = (figures: FiledFigure[] | null) =>
  filed('feb', '2026-02-01', '2026-02-28', { filedFigures: figures });
/** The first two rows of "Other filings in this period"; a missing one is an empty element. */
const rows = async () => {
  const list = await within(await report()).findByRole('list', {
    name: 'Other filings in this period',
  });
  const [first = document.createElement('li'), second = document.createElement('li')] =
    within(list).getAllByRole('listitem');
  return [first, second] as const;
};

describe('other filings in the period', () => {
  it('tell a filing with nothing in it from one whose figures are not known', async () => {
    open(openQ1, { only: marchSeed().concat(january(null), february([])) });
    const [unknown, nothing] = await rows();
    expect(within(unknown).queryByText(/Net tax/)).toBeNull();
    expect(within(nothing).getByText('Net tax: filed $0.00 CAD')).toBeVisible();
  });

  it('say only what was filed, in each currency’s own decimals', async () => {
    const kept = [figure('JPY', 30), figure('BHD', 1500), figure('PTS', 12)];
    open(openQ1, {
      only: marchSeed().concat(custom('pts', 'PTS', 2), january(kept)),
    });
    const [row] = await rows();
    const lines = within(row)
      .getAllByText(/^Net tax/)
      .map((line) => line.textContent);
    expect(lines).toHaveLength(3);
    expect(lines[0]).toMatch(/^Net tax: filed ¥30 /);
    expect(lines[1]).toMatch(/1\.500/);
    expect(lines[2]).toMatch(/0\.12/);
    expect(within(row).queryByText(/now/)).toBeNull();
  });

  it('keep their figures when their date or note is edited, with no tick box', async () => {
    const app = open(openQ1, { only: marchSeed().concat(january([figure('CAD', 500)])) });
    const [row] = await rows();
    await app.user.click(within(row).getByRole('button', { name: /^Edit Filing/ }));
    expect(dialog().queryByRole('checkbox')).toBeNull();
    await app.user.type(dialog().getByLabelText('Confirmation number or note (optional)'), 'Ref 9');
    await press(app, 'Save Changes');
    await closed();
    expect(await app.run('SELECT note FROM tax_filings')).toEqual([{ note: 'Ref 9' }]);
    expect(await keptInDatabase(app)).toEqual([
      '[{"currency":"CAD","collected":500,"paid":0,"income":0,"expenses":0}]',
    ]);
  });
});

describe('the figures of the page', () => {
  const two = () =>
    taxSeed(
      ...entrySeed([
        sale('Cad', march),
        sale('Usd', { ...march, currency: 'USD' as CurrencyCode }),
      ]),
    );

  it('have a window line per currency and one tick box for them all', async () => {
    const app = open(openQ1, { only: two() });
    await app.user.click(await markButton(MARK_Q1));
    expect(dialog().getAllByText(/^Kept with this filing: Net tax /)).toHaveLength(2);
    await press(app, 'Mark Filed');
    await closed();
    await app.run('UPDATE entries SET tax_amount = 1300');
    await app.run("UPDATE tax_filings SET filed_figures = '[]'");
    await refresh();
    await app.user.click((await filing()).getByRole('button', { name: /^Edit Filing/ }));
    expect(tickBox("Keep today's figures: net tax $13.00 CAD, $13.00 USD")).not.toBeChecked();
  });

  it('say "filed 0.00, now" for what was filed empty', async () => {
    open(openQ1, {
      only: marchSeed().concat(filed('q1', '2026-01-01', '2026-03-31', { filedFigures: [] })),
    });
    const own = within(await section(/^Filed on/));
    expect(own.getByText('Net tax: filed $0.00 CAD, now $120.00 CAD')).toBeVisible();
    expect(own.queryByText('Net tax: filed $0.00 CAD')).toBeNull();
  });

  it('keep the minus of a net to get back', async () => {
    const app = open(openQ1, { only: taxSeed(...entrySeed([purchase('Buy', march)])) });
    await app.user.click(await markButton(MARK_Q1));
    expect(
      dialog().getByText(/^Kept with this filing: Net tax −\u2060?\$6\.50 CAD$/),
    ).toBeVisible();
    await press(app, 'Mark Filed');
    await closed();
    expect((await filing()).getByText(/^Net tax: filed −\u2060?\$6\.50 CAD$/)).toBeVisible();
  });

  it('are never kept narrowed by Filters', async () => {
    const app = open(openQ1, { only: marchSeed() });
    await markButton(MARK_Q1);
    await applyFilter(app, 'Business Chequing');
    expect(within(await report()).queryByRole('button', { name: MARK_Q1 })).toBeNull();
    await app.user.click(
      await within(await report()).findByRole('button', { name: 'Clear extra filters' }),
    );
    await app.user.click(await markButton(MARK_Q1));
    await press(app, 'Mark Filed');
    await closed();
    expect(await keptInDatabase(app)).toEqual([
      '[{"currency":"CAD","collected":12000,"paid":0,"income":100000,"expenses":0}]',
    ]);
  });
});
