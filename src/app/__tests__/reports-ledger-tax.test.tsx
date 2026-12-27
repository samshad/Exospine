// @vitest-environment jsdom
import { bookSeed, entrySeed, testBook } from '@/db/testing';
import {
  type BookId,
  type CategoryId,
  DEFAULT_ACCOUNT_ID,
  type MinorUnits,
  type TaxRate,
} from '@/domain';
import { clearMediaWidth, mockMediaWidth } from '@/test/mock-media-width';
import { moneyText } from '@/test/money-text';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { dec } from './helpers/ledger-seed';
import { ONBOARDED, renderApp } from './helpers/render-app';
import { TAX_ON } from './helpers/tax-entry-seed';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const SHOP = testBook({ id: 'shop' as BookId, name: 'Beta Shop', kind: 'business', sortOrder: 1 });
const BUY = 'cat-groceries' as CategoryId;
const SELL = 'cat-salary' as CategoryId;

const line = (title: string, date: string, amount: number, tax: number | null, over: object = {}) =>
  dec(title, date, {
    amount: amount as MinorUnits,
    categoryId: BUY,
    ...(tax === null
      ? {}
      : { taxRate: (tax === 0 ? 0 : 13000) as TaxRate, taxAmount: tax as MinorUnits }),
    ...over,
  });

/** Seven December lines, all in the Home Book, and one in November. */
const SEED = [
  ...ONBOARDED,
  ...bookSeed([SHOP]),
  ...entrySeed([
    line('Buy', '2026-12-01', 11300, 1300),
    line('Sale', '2026-12-02', 22600, 2600, { direction: 'inflow', categoryId: SELL }),
    line('BuyBack', '2026-12-03', 1130, 130, { direction: 'inflow' }),
    line('SaleBack', '2026-12-04', 2260, 260, { categoryId: SELL }),
    line('Zero', '2026-12-05', 500, 0),
    line('Plain', '2026-12-06', 700, null),
    line('Over', '2026-12-07', 100, 500),
    line('Solo', '2026-11-10', 11300, 1300),
  ]),
];
const MONTH = '/reports/monthly-ledger?month=2026-12';
const CASH = `/reports/ledger/${DEFAULT_ACCOUNT_ID}?month=2026-12`;
const KEY = 'reports-ledger:k1';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
  window.sessionStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
  clearMediaWidth();
});

function open({ path = MONTH, taxOn = true } = {}) {
  const rendered = renderApp({ path, historyKey: 'k1', seed: taxOn ? [...SEED, TAX_ON] : SEED });
  return { ...rendered, user: userEvent.setup({ advanceTimers: vi.advanceTimersByTime }) };
}
type Opened = ReturnType<typeof open>;

const heading = (tail: string, month = 'December') =>
  screen.findByRole('heading', { name: `${month} 2026 Monthly Spending List (${tail})` });
const press = async (user: Opened['user'], name: string | RegExp) => {
  await user.click(await screen.findByRole('button', { name }));
};
const basis = () => screen.getByRole('radiogroup', { name: 'Amount basis' });
const pickPreTax = async (user: Opened['user']) => {
  await user.click(within(basis()).getByRole('radio', { name: 'Pre-tax' }));
};
const tableRows = () =>
  within(screen.getByRole('table'))
    .getAllByRole('row')
    .map((row) => Array.from(row.children).map((cell) => cell.textContent));
const summary = () => screen.getByRole('group', { name: 'Summary' }).textContent;
const session = () => window.sessionStorage.getItem(KEY) ?? '';
const card = (title: string) => screen.getByText(title).closest('button') as HTMLElement;
const keepPreTax = () => {
  window.sessionStorage.setItem(
    KEY,
    JSON.stringify({ scope: null, panel: '', minAmount: '', maxAmount: '', basis: 'pre-tax' }),
  );
};

const HEADS = ['Day', 'Description', 'Account', 'Pre-tax', 'Tax paid', 'Tax collected', 'Total'];
const cells = (day: string, title: string, ...amounts: string[]) => [
  day,
  title,
  'Cash',
  ...amounts.map((text) => (text === '' ? '' : `${moneyText(text)} CAD`)),
];

describe('Monthly Ledger table with Tax on', () => {
  beforeEach(() => {
    mockMediaWidth(1280);
  });

  it('puts each amount and its tax in the seven columns', async () => {
    open();
    await heading('7 entries, with tax');
    expect(tableRows()).toEqual([
      HEADS,
      cells('1', 'Buy', '−$100.00', '$13.00', '', '−$113.00'),
      cells('2', 'Sale', '+$200.00', '', '$26.00', '+$226.00'),
      cells('3', 'BuyBack', '+$10.00', '−$1.30', '', '+$11.30'),
      cells('4', 'SaleBack', '−$20.00', '', '−$2.60', '−$22.60'),
      cells('5', 'Zero', '−$5.00', '$0.00', '', '−$5.00'),
      cells('6', 'Plain', '−$7.00', '', '', '−$7.00'),
      cells('7', 'Over', '', '$5.00', '', '−$1.00'),
    ]);
  });

  it('switches the heading and the totals to Pre-tax, never the table', async () => {
    const { user } = open();
    await heading('7 entries, with tax');
    expect(within(basis()).getByRole('radio', { name: 'Full Total' })).toBeChecked();
    expect(summary()).toContain('203.40');
    expect(summary()).toContain('114.70');
    const table = tableRows();
    await pickPreTax(user);
    await heading('7 entries, before tax');
    await waitFor(() => {
      expect(summary()).toContain('180.00');
    });
    expect(summary()).toContain('98.00');
    expect(summary()).toContain('82.00');
    expect(tableRows()).toEqual(table);
    await press(user, 'Previous month');
    await heading('1 entry, before tax', 'November');
  });

  it('keeps Pre-tax after Back and a reload', async () => {
    const first = open();
    await heading('7 entries, with tax');
    await pickPreTax(first.user);
    await heading('7 entries, before tax');
    await act(async () => {
      await first.router.navigate('/entries');
    });
    await act(async () => {
      await first.router.navigate(-1);
    });
    await heading('7 entries, before tax');
    first.unmount();
    open();
    await heading('7 entries, before tax');
  });

  it('keeps Pre-tax while Tax is off, through Apply, Reset and the Book switch', async () => {
    keepPreTax();
    const { user, router } = open({ taxOn: false });
    await heading('7 entries');
    await waitFor(() => {
      expect(summary()).toContain('203.40');
    });
    expect(summary()).toContain('114.70');
    expect(summary()).toContain('88.70');
    await press(user, 'Filters');
    await press(user, 'Apply');
    await press(user, 'Filters');
    const panel = await screen.findByRole('dialog', { name: 'Filters' });
    await user.click(within(panel).getByRole('button', { name: 'Reset' }));
    await press(user, 'Apply');
    const ledger = screen.getByRole('heading', { name: 'Monthly Notebook Ledger' });
    await user.click(
      within(ledger.closest('section') ?? document.body).getByRole('radio', { name: 'Home' }),
    );
    await heading('7 entries');
    expect(session()).toContain('"basis":"pre-tax"');
    await act(async () => {
      await router.navigate('/settings');
    });
    const toggle = await screen.findByRole('switch', { name: 'Tax' });
    await waitFor(() => {
      expect(toggle).toBeEnabled();
    });
    await user.click(toggle);
    await waitFor(() => {
      expect(toggle).toBeChecked();
    });
    await act(async () => {
      await router.navigate(-1);
    });
    await heading('7 entries, before tax');
  });

  it('is there for one Account’s ledger, which starts on Full Total', async () => {
    const { user } = open({ path: CASH });
    await heading('7 entries, with tax');
    expect(tableRows()[0]).toEqual(HEADS);
    expect(within(basis()).getByRole('radio', { name: 'Full Total' })).toBeChecked();
    await pickPreTax(user);
    await heading('7 entries, before tax');
  });

  it('is today’s ledger with Tax off', async () => {
    open({ taxOn: false });
    await heading('7 entries');
    expect(tableRows()[0]).toEqual(['Day', 'Description', 'Account', 'Total']);
    expect(screen.queryByRole('radiogroup', { name: 'Amount basis' })).toBeNull();
    expect(screen.getByRole('columnheader', { name: 'Day' }).className).toBe(
      'w-16 px-3 py-2 font-medium',
    );
    expect(screen.getByRole('columnheader', { name: 'Total' }).className).toBe(
      'w-40 px-3 py-2 text-right font-medium',
    );
  });
});

describe('Monthly Ledger cards with Tax on', () => {
  beforeEach(() => {
    mockMediaWidth(360);
  });

  it('adds the line in Full Total and in Pre-tax, and the tax alone when it is above the amount', async () => {
    const { user } = open();
    await heading('7 entries, with tax');
    expect(card('Buy')).toHaveTextContent(moneyText('Pre-tax −$100.00 CAD'));
    expect(card('Buy')).toHaveTextContent('Tax paid $13.00 CAD');
    expect(card('Sale')).toHaveTextContent('Tax collected $26.00 CAD');
    expect(card('Over')).toHaveTextContent('Tax paid $5.00 CAD');
    expect(card('Over')).not.toHaveTextContent('Pre-tax');
    expect(card('Plain')).not.toHaveTextContent(/Tax |Pre-tax|Total/);
    expect(card('Buy')).toHaveTextContent(moneyText('−$113.00 CAD'));
    await pickPreTax(user);
    await heading('7 entries, before tax');
    expect(card('Buy')).toHaveTextContent(moneyText('Total −$113.00 CAD'));
    expect(card('Buy')).toHaveTextContent('Tax paid $13.00 CAD');
    expect(card('Buy')).toHaveTextContent(moneyText('−$100.00 CAD'));
    expect(card('Buy')).not.toHaveTextContent('Pre-tax');
    expect(card('Over')).not.toHaveTextContent('Total');
    expect(card('Over')).toHaveTextContent(moneyText('−$1.00 CAD'));
    expect(card('Over')).toHaveTextContent('Tax paid $5.00 CAD');
    expect(card('Over')).not.toHaveTextContent('Pre-tax');
  });

  it('opens the Entry, with its full amount, on a press on the line', async () => {
    const { user } = open({ path: CASH });
    await heading('7 entries, with tax');
    await pickPreTax(user);
    await heading('7 entries, before tax');
    await user.click(within(card('Buy')).getByText(moneyText('Total −$113.00 CAD')));
    const editor = await screen.findByRole('dialog');
    expect(await within(editor).findByLabelText('Amount')).toHaveValue('113.00');
  });

  it('adds no line, and keeps the full amount, with Tax off after Pre-tax', async () => {
    keepPreTax();
    open({ taxOn: false });
    await heading('7 entries');
    expect(card('Buy')).toHaveTextContent(moneyText('−$113.00 CAD'));
    expect(card('Buy')).not.toHaveTextContent(/Tax paid|Pre-tax/);
  });
});
