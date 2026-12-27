// @vitest-environment jsdom
import { bookSeed, entrySeed } from '@/db/testing';
import type { CivilDate, CurrencyCode, MinorUnits } from '@/domain';
import { act, screen, within } from '@testing-library/react';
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
} from './helpers/filed-figures-screen';
import { sale, taxSeed } from './helpers/tax-entry-seed';
import {
  type App,
  closed,
  CONSULTING,
  filed,
  markButton,
  open,
  refresh,
  report,
  section,
  settle,
} from './helpers/tax-filing-screen';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(setUp);
afterEach(cleanUp);

const AT_120 = 'Kept with this filing: Net tax $120.00 CAD';
const FIGURES_120 = '[{"currency":"CAD","collected":12000,"paid":0,"income":100000,"expenses":0}]';
const go = async (app: App, search: string) => {
  await act(async () => {
    await app.router.navigate(`/reports/tax?${search}`);
  });
  await settle();
};
/** Each step in history has its own Filters, so Back can change them behind an open window. */
const goBack = async (app: App) => {
  await act(async () => {
    await app.router.navigate(-1);
  });
  await settle();
};

describe('a window that is open while the page behind it changes', () => {
  it('marks the period it was opened for, with the figures of that period', async () => {
    const app = open(openQ1, { only: marchSeed() });
    await app.user.click(await markButton(MARK_Q1));
    await go(app, 'period=2026-Q2&book=all');
    expect(dialog().getByText(AT_120)).toBeVisible();
    await press(app, 'Mark Filed');
    await closed();
    expect(await app.rows()).toMatchObject([{ period_start: '2026-01-01' }]);
    expect(await keptInDatabase(app)).toEqual([FIGURES_120]);
  });

  it('marks with the whole figures when Filters come on behind it', async () => {
    const app = open(openQ1, { only: marchSeed() });
    await applyFilter(app, 'Cash');
    await go(app, 'period=2026-Q1&book=all');
    await app.user.click(await markButton(MARK_Q1));
    expect(screen.queryByText('1 extra filter on')).toBeNull();
    await goBack(app);
    expect(screen.getByText('1 extra filter on')).toBeInTheDocument();
    expect(dialog().getByText(AT_120)).toBeVisible();
    await press(app, 'Mark Filed');
    await closed();
    expect(await keptInDatabase(app)).toEqual([FIGURES_120]);
  });

  it('gets no tick box when Filters go off behind it, and leaves the kept figures', async () => {
    const app = await filedMarch();
    await changeMarch(app);
    await go(app, 'period=2026-Q1&book=all');
    await applyFilter(app, 'Business Chequing');
    await app.user.click((await filing()).getByRole('button', { name: /^Edit Filing/ }));
    expect(screen.getByText('1 extra filter on')).toBeInTheDocument();
    await goBack(app);
    expect(screen.queryByText('1 extra filter on')).toBeNull();
    expect(dialog().queryByRole('checkbox')).toBeNull();
    await press(app, 'Save Changes');
    await closed();
    expect(await keptInDatabase(app)).toEqual([FIGURES_120]);
  });
});

describe('the filed figures of the page', () => {
  it('say 0.00 for a currency that is gone, and for one that is new', async () => {
    const app = await filedMarch();
    await app.run("UPDATE entries SET currency = 'USD', tax_amount = 2000");
    await refresh();
    const own = await filing();
    expect(own.getByText('Net tax: filed $120.00 CAD, now $0.00 CAD')).toBeVisible();
    expect(own.getByText('Net tax: filed $0.00 USD, now $20.00 USD')).toBeVisible();
  });

  it('are those of all Books, or of the one Book in view', async () => {
    const march = { occurredOn: '2026-03-10' as CivilDate };
    const zero = 0 as MinorUnits;
    const kept = {
      currency: 'CAD' as CurrencyCode,
      collected: 500 as MinorUnits,
      paid: zero,
      income: zero,
      expenses: zero,
    };
    const app = open(openQ1, {
      only: taxSeed(
        ...bookSeed([CONSULTING]),
        ...entrySeed([
          sale('Shop', march),
          sale('Advice', { ...march, bookId: CONSULTING.id, taxAmount: 700 as MinorUnits }),
        ]),
        filed('jan', '2026-01-01', '2026-01-31', { bookId: CONSULTING.id, filedFigures: [kept] }),
      ),
    });
    await app.user.click(await markButton(MARK_Q1));
    expect(dialog().getByText('Kept with this filing: Net tax $20.00 CAD')).toBeVisible();
    await press(app, 'Mark Filed');
    await closed();
    expect((await filing()).getByText('Net tax: filed $20.00 CAD')).toBeVisible();

    // With one Book in view, the filing of all Books is another one: it is not compared.
    await go(app, 'period=2026-Q1&book=consulting');
    const list = within(
      await within(await report()).findByRole('list', { name: 'Other filings in this period' }),
    );
    expect(list.getByText('Net tax: filed $20.00 CAD')).toBeVisible();
    expect(list.getByText('Net tax: filed $5.00 CAD')).toBeVisible();
    expect(list.queryByText(/now/)).toBeNull();
    await app.user.click(await markButton(MARK_Q1));
    expect(dialog().getByText('Kept with this filing: Net tax $7.00 CAD')).toBeVisible();
    await press(app, 'Mark Filed');
    await closed();

    // A change in the other Book is no change of this return.
    await app.run("UPDATE entries SET tax_amount = 900 WHERE book_id = 'shop'");
    await refresh();
    const own = within(await section(/^Filed on/));
    expect(own.getByText('Net tax: filed $7.00 CAD')).toBeVisible();
    expect(own.queryByText(/now/)).toBeNull();
  });
});
