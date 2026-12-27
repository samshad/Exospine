// @vitest-environment jsdom
import type { Statement } from '@/db';
import { bookSeed, entrySeed, testBook, type testEntry } from '@/db/testing';
import {
  type BookId,
  type CategoryId,
  type CivilDate,
  DEFAULT_ACCOUNT_ID,
  HOME_BOOK_ID,
  type MinorUnits,
  type TaxRate,
} from '@/domain';
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { controlledStart } from './helpers/controlled-start';
import { ONBOARDED, renderApp } from './helpers/render-app';
import { sale, TAX_ON, taxSeed } from './helpers/tax-entry-seed';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const page = vi.hoisted(() => ({ size: 200 }));
vi.mock('@/db/repositories/entries-repository', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  get ENTRY_PAGE_SIZE() {
    return page.size;
  },
}));

type Over = Parameters<typeof testEntry>[0];

const atHome: Over = { bookId: HOME_BOOK_ID, accountId: DEFAULT_ACCOUNT_ID };
const untaxed: Over = { taxRate: null, taxAmount: null };
const PAGE = '/reports/tax?period=2026-Q3&book=all';
const LOAD_ERROR = 'Could not load the Tax report for this period.';
const LIST_READ = /ORDER BY[\s\S]*LIMIT \?/;
const COUNT_READ = /SELECT e\.id AS id, e\.transfer_group/;

const setting = (key: string, value: string): Statement => ({
  sql: 'INSERT INTO synced_settings (key, value, updated_at) VALUES (?, ?, 1)',
  params: [key, value],
});
const COMMA = [
  setting('customNumberFormat', 'true'),
  setting('thousandsSeparator', '.'),
  setting('decimalSeparator', ','),
];

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
  window.sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const user = () => userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

function open(entries: ReturnType<typeof testEntry>[], path = PAGE, ...more: Statement[]) {
  return renderApp({ path, seed: taxSeed(...more, ...entrySeed(entries)) });
}

const report = () => screen.findByRole('region', { name: 'Tax Report' });
/** The figures of the page: they draw only once every read, the list's included, is in. */
const figures = async () => within(await report()).findByRole('region', { name: 'CAD' });
const list = async () => within(await report()).findByRole('region', { name: 'Taxed entries' });
const noList = async () => {
  expect(within(await report()).queryByRole('region', { name: 'Taxed entries' })).toBeNull();
};
const rows = async () => within(await list()).getAllByRole('button');
const row = async (title: string) =>
  within(await list()).findByRole('button', { name: new RegExp(title) });

describe('the taxed entries of a Tax Report', () => {
  it('names the tax by its label and rate, or "Tax" without them', async () => {
    open([
      sale('Labelled', { taxLabel: 'HST' }),
      sale('Unlabelled'),
      sale('Blank', { taxLabel: '' }),
      sale('Typed', { taxRate: null }),
    ]);
    expect(await row('Labelled')).toHaveTextContent('HST 13%');
    expect(await row('Unlabelled')).toHaveTextContent('Tax 13%');
    expect(await row('Blank')).toHaveTextContent('Tax 13%');
    const typed = await row('Typed');
    expect(within(typed).getByText('Tax', { exact: true })).toBeInTheDocument();
    expect(typed).not.toHaveTextContent('%');
    expect(await list()).toHaveTextContent('4 entries');
  });

  it('shows the Book, the date, the pre-tax amount and the tax on each row', async () => {
    const groceries = 'cat-groceries' as CategoryId;
    open([sale('Sale'), sale('Paint', { direction: 'outflow', categoryId: groceries })]);
    const sold = await row('Sale');
    expect(sold).toHaveTextContent(/Shop/);
    expect(sold).toHaveTextContent('Aug 10, 2026');
    expect(sold).toHaveTextContent(/Pre-tax \D*100\.00/);
    expect(sold).toHaveTextContent(/Tax collected \D*13\.00/);
    expect(await row('Paint')).toHaveTextContent(/Tax paid \D*13\.00/);
  });

  it('carries a minus on both figures of a Refund, beside its badge', async () => {
    open([sale('Returned', { direction: 'outflow' }), sale('Plain')]);
    const returned = await row('Returned');
    expect(returned).toHaveTextContent('Sales refund');
    expect(returned).toHaveTextContent(/Pre-tax −\D*100\.00/);
    expect(returned).toHaveTextContent(/Tax collected −\D*13\.00/);
    const sold = await row('Plain');
    expect(sold).not.toHaveTextContent('refund');
    expect(sold).not.toHaveTextContent('−');
  });

  it('writes amounts and rates with a decimal comma', async () => {
    open([sale('Sale', { taxRate: 9975 as TaxRate })], PAGE, ...COMMA);
    const sold = await row('Sale');
    expect(sold).toHaveTextContent('Tax 9,975%');
    expect(sold).toHaveTextContent(/Pre-tax \D*100,00/);
    expect(sold).toHaveTextContent(/Tax collected \D*13,00/);
  });

  it('shows no "Pre-tax" for a tax above its amount, and 0 tax for a rate without one', async () => {
    open([sale('Over', { taxAmount: 20000 as MinorUnits }), sale('Rateonly', { taxAmount: null })]);
    const over = await row('Over');
    expect(over).toHaveTextContent(/Tax collected \D*200\.00/);
    expect(over).not.toHaveTextContent('Pre-tax');
    expect(await row('Rateonly')).toHaveTextContent(/Tax collected \D*0\.00/);
  });

  it('lists the newest first', async () => {
    open([
      sale('Middle', { occurredOn: '2026-08-10' as CivilDate }),
      sale('Oldest', { occurredOn: '2026-07-02' as CivilDate }),
      sale('Newest', { occurredOn: '2026-09-20' as CivilDate }),
    ]);
    const titles = (await rows()).map((each) => /Newest|Middle|Oldest/.exec(each.textContent)?.[0]);
    expect(titles).toEqual(['Newest', 'Middle', 'Oldest']);
  });

  it('puts the title and the Book before the figures, for a narrow screen', async () => {
    open([sale('Sale')]);
    const text = (await row('Sale')).textContent;
    const at = (word: string) => text.indexOf(word);
    expect(at('Sale')).toBe(0);
    expect(at('Shop')).toBeGreaterThan(at('Sale'));
    expect(at('Pre-tax')).toBeGreaterThan(at('Shop'));
    expect(at('Tax collected')).toBeGreaterThan(at('Pre-tax'));
  });

  it('lists a Home Entry under All, with its Book', async () => {
    open([sale('Bread', { ...atHome, direction: 'outflow' })]);
    expect(await row('Bread')).toHaveTextContent('Home');
  });

  it('lists and counts only the chosen period and Book', async () => {
    open(
      [
        sale('Inside', atHome),
        sale('Before', { ...atHome, occurredOn: '2026-06-30' as CivilDate }),
        sale('After', { ...atHome, occurredOn: '2026-10-01' as CivilDate }),
        sale('Elsewhere'),
      ],
      '/reports/tax?period=2026-Q3&book=home',
    );
    const found = await list();
    expect(found).toHaveTextContent('1 entry');
    expect(await rows()).toHaveLength(1);
    expect(found).toHaveTextContent('Inside');
  });

  it('leaves out a Loan Payment with stored tax and an Entry whose Book is gone', async () => {
    open([
      sale('Sale'),
      sale('Repayment', { kind: 'loan-payment' }),
      sale('Orphan', { bookId: 'gone' as BookId }),
    ]);
    const found = await list();
    expect(found).toHaveTextContent('1 entry');
    expect(await rows()).toHaveLength(1);
    expect(found).not.toHaveTextContent(/Repayment|Orphan/);
  });

  it('neither lists nor counts a taxed Entry with no Category, as the figures do', async () => {
    open([sale('Sale'), sale('Loose', { categoryId: null })]);
    const found = await list();
    expect(found).toHaveTextContent('1 entry');
    expect(await rows()).toHaveLength(1);
    expect(found).not.toHaveTextContent('Loose');
  });

  it('opens the Entry on a tap, and shows the change on return', async () => {
    const actor = user();
    open([sale('Sale')]);
    await actor.click(await row('Sale'));
    const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
    const title = await within(dialog).findByLabelText('Title (optional)');
    await actor.type(title, ' edited');
    await actor.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(await row('Sale edited')).toBeInTheDocument();
  });
});

describe('the taxed entries with nothing to show yet', () => {
  it('draws no section when the period has no taxed Entry', async () => {
    open([sale('Plain', untaxed)]);
    await figures();
    await noList();
  });

  it.each([
    ['the list', LIST_READ],
    ['the count', COUNT_READ],
    ['the figures', /COUNT\(\*\) AS entry_count/],
  ])('is blank while %s is read', async (_, match) => {
    const controlled = controlledStart(taxSeed(...entrySeed([sale('Sale')])));
    let release: () => void = () => undefined;
    const until = new Promise<void>((resolve) => {
      release = resolve;
    });
    controlled.control.holdReads = { match, until };
    renderApp({ path: PAGE, start: controlled.start });
    await within(await report()).findByRole('button', { name: /^Q3 2026/ });
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 100)));
    await noList();
    // The page has one load state, so the figures wait with the list.
    expect(within(await report()).queryByRole('region', { name: 'CAD' })).toBeNull();
    expect(within(await report()).queryByText(LOAD_ERROR)).toBeNull();
    controlled.control.holdReads = null;
    await act(async () => {
      release();
      await Promise.resolve();
    });
    expect(await list()).toHaveTextContent('1 entry');
  });

  it.each([
    ['the list', LIST_READ],
    ['the count', COUNT_READ],
  ])("says the page's error when %s fails, and Retry reads it again", async (_, match) => {
    const controlled = controlledStart(taxSeed(...entrySeed([sale('Sale')])));
    controlled.control.failReads = match;
    renderApp({ path: PAGE, start: controlled.start });
    expect(await within(await report()).findByText(LOAD_ERROR)).toBeInTheDocument();
    await noList();
    controlled.control.failReads = null;
    await user().click(within(await report()).getByRole('button', { name: 'Retry' }));
    expect(await list()).toHaveTextContent('1 entry');
    expect(within(await report()).queryByText(LOAD_ERROR)).toBeNull();
  });
});

describe('the next page of taxed entries', () => {
  let atEnd = false;
  /** Scrolls the end of the list into view, for the observer that watches it now. */
  let reachEnd: () => void = () => undefined;

  beforeEach(() => {
    page.size = 5;
    atEnd = false;
    // Says the end is in view, as a browser does on every new observer, once `atEnd` is set.
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        readonly seen: (items: { isIntersecting: boolean }[]) => void;
        constructor(seen: (items: { isIntersecting: boolean }[]) => void) {
          this.seen = seen;
        }
        observe() {
          reachEnd = () => {
            this.seen([{ isIntersecting: true }]);
          };
          if (atEnd) queueMicrotask(reachEnd);
        }
        disconnect() {
          return undefined;
        }
      },
    );
  });
  afterEach(() => {
    page.size = 200;
    vi.unstubAllGlobals();
  });

  /** The report with 6 taxed Entries: one full page of 5 and one Entry more. */
  async function openLong() {
    const many = Array.from({ length: 6 }, (_, i) => sale(`Sale-${String(i)}`));
    const controlled = controlledStart(taxSeed(...entrySeed(many)));
    renderApp({ path: PAGE, start: controlled.start });
    expect(await rows()).toHaveLength(5);
    return controlled;
  }

  it.each([
    ['during', true],
    ['after', false],
  ])('loads when the end is reached %s a refresh that changed nothing', async (_, during) => {
    const { control } = await openLong();
    let release: () => void = () => undefined;
    const until = new Promise<void>((resolve) => {
      release = resolve;
    });
    control.holdReads = { match: LIST_READ, until };
    act(() => {
      window.dispatchEvent(new Event('visibilitychange'));
    });
    // A redraw while the refresh runs.
    await user().click(within(await report()).getByRole('switch', { name: 'Category breakdown' }));
    const scrollToEnd = () => {
      act(() => {
        atEnd = true;
        reachEnd();
      });
    };
    if (during) scrollToEnd();
    expect(await rows()).toHaveLength(5);
    control.holdReads = null;
    await act(async () => {
      release();
      await new Promise((resolve) => setTimeout(resolve, 300));
    });
    if (!during) scrollToEnd();
    await waitFor(() => {
      const section = screen.getByRole('region', { name: 'Taxed entries' });
      expect(within(section).getAllByRole('listitem')).toHaveLength(6);
    });
  });

  it('loads at the end of the list, and a failure there keeps the page', async () => {
    const controlled = await openLong();
    expect(await list()).toHaveTextContent('6 entries');

    controlled.control.failReads = LIST_READ;
    atEnd = true;
    // Any redraw observes the end again.
    await user().click(within(await report()).getByRole('switch', { name: 'Category breakdown' }));
    expect(await within(await list()).findByText(LOAD_ERROR)).toBeInTheDocument();
    expect(within(await list()).getAllByRole('listitem')).toHaveLength(5);
    expect(within(await report()).getByRole('region', { name: 'CAD' })).toBeInTheDocument();

    controlled.control.failReads = null;
    await user().click(within(await list()).getByRole('button', { name: 'Retry' }));
    await waitFor(() => {
      const section = screen.getByRole('region', { name: 'Taxed entries' });
      expect(within(section).getAllByRole('listitem')).toHaveLength(6);
    });
    expect(within(await report()).queryByText(LOAD_ERROR)).toBeNull();
  });
});

const OLD = testBook({ id: 'old' as BookId, name: 'Old Shop' });
const ARCHIVED_ONLY: readonly Statement[] = [
  ...ONBOARDED,
  TAX_ON,
  ...bookSeed([OLD]),
  { sql: "UPDATE books SET is_archived = 1 WHERE id = 'old'", params: [] },
];

describe('the Book on a taxed entry', () => {
  it('shows when the only Business Book is archived', async () => {
    renderApp({
      path: '/reports/tax?period=2026-Q3&book=business',
      seed: [
        ...ARCHIVED_ONLY,
        ...entrySeed([sale('Sale', { bookId: OLD.id, accountId: DEFAULT_ACCOUNT_ID })]),
      ],
    });
    expect(await row('Sale')).toHaveTextContent('Old Shop');
  });

  it('never shows for a person with only Home', async () => {
    renderApp({
      path: '/reports/tax?period=2026-Q3&book=home',
      seed: [...ONBOARDED, TAX_ON, ...entrySeed([sale('Bread', atHome)])],
    });
    expect(await row('Bread')).not.toHaveTextContent('Home');
  });
});
