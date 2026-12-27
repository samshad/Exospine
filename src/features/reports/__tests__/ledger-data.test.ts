import {
  civilDate,
  DEFAULT_MARKS,
  EMPTY_FILTER,
  HOME_BOOK_ID,
  periodOf,
  type Book,
  type BookId,
} from '@/domain';
import { describe, expect, it } from 'vitest';

import {
  EMPTY_LEDGER_SESSION,
  EMPTY_PANEL_SESSION,
  isEmptyLedgerSession,
  isEmptyPanelSession,
  isLedgerSession,
  isPanelSession,
  ledgerFilter,
  ledgerMonth,
  ledgerScope,
  panelFilterOf,
  sessionWithPanel,
} from '../model/ledger-data';
import { filtersLabel, ledgerHeading } from '../model/ledger-texts';

const date = (y: number, m: number, d: number) => {
  const result = civilDate(y, m, d);
  if (!result.ok) throw new Error('bad date');
  return result.value;
};
const SHOP = 'shop' as BookId;
const shop = { id: SHOP } as Book;
const home = { id: HOME_BOOK_ID } as Book;

describe('isLedgerSession', () => {
  it('takes the empty session and every valid Book scope', () => {
    expect(isLedgerSession(EMPTY_LEDGER_SESSION)).toBe(true);
    expect(isLedgerSession({ ...EMPTY_LEDGER_SESSION, scope: { kind: 'all' } })).toBe(true);
    expect(isLedgerSession({ ...EMPTY_LEDGER_SESSION, scope: { kind: 'one', bookId: SHOP } })).toBe(
      true,
    );
  });

  it('refuses junk', () => {
    expect(isLedgerSession(null)).toBe(false);
    expect(isLedgerSession({ ...EMPTY_LEDGER_SESSION, scope: { kind: 'one' } })).toBe(false);
    expect(isLedgerSession({ ...EMPTY_LEDGER_SESSION, panel: 3 })).toBe(false);
    expect(isLedgerSession({ scope: null, panel: '', minAmount: '' })).toBe(false);
  });

  it('takes an old session with no basis and both bases, and refuses any other', () => {
    expect(isLedgerSession({ scope: null, panel: '', minAmount: '', maxAmount: '' })).toBe(true);
    expect(isLedgerSession({ ...EMPTY_LEDGER_SESSION, basis: 'full' })).toBe(true);
    expect(isLedgerSession({ ...EMPTY_LEDGER_SESSION, basis: 'pre-tax' })).toBe(true);
    expect(isLedgerSession({ ...EMPTY_LEDGER_SESSION, basis: 'net' })).toBe(false);
  });

  it('keeps a session in Pre-tax, which is not empty', () => {
    expect(isEmptyLedgerSession({ ...EMPTY_LEDGER_SESSION, basis: 'pre-tax' })).toBe(false);
    expect(isEmptyLedgerSession({ ...EMPTY_LEDGER_SESSION, basis: 'full' })).toBe(true);
  });

  it('calls only the untouched session empty', () => {
    expect(isEmptyLedgerSession(EMPTY_LEDGER_SESSION)).toBe(true);
    expect(isEmptyLedgerSession({ ...EMPTY_LEDGER_SESSION, minAmount: '5' })).toBe(false);
  });
});

describe('the Filters panel part of the session', () => {
  it('is checked and called empty without a Book', () => {
    expect(isPanelSession({ panel: '', minAmount: '', maxAmount: '' })).toBe(true);
    expect(isPanelSession(null)).toBe(false);
    expect(isPanelSession({ ...EMPTY_PANEL_SESSION, panel: 3 })).toBe(false);
    expect(isPanelSession({ panel: '', minAmount: '' })).toBe(false);
    expect(isEmptyPanelSession(EMPTY_PANEL_SESSION)).toBe(true);
    expect(isEmptyPanelSession({ ...EMPTY_PANEL_SESSION, maxAmount: '5' })).toBe(false);
  });

  it('keeps the other parts of a session of another shape', () => {
    const session = { ...EMPTY_PANEL_SESSION, byCategory: true, tilesYear: 2025 };
    const next = sessionWithPanel(session, { ...EMPTY_FILTER, minAmount: '12' }, DEFAULT_MARKS);
    expect([next.byCategory, next.tilesYear, next.minAmount]).toEqual([true, 2025, '12']);
  });

  it('stamps typed bounds, and leaves no marks behind without bounds', () => {
    const marks = { thousands: '.', decimal: ',' };
    const typed = sessionWithPanel(
      EMPTY_PANEL_SESSION,
      { ...EMPTY_FILTER, minAmount: '5,00' },
      marks,
    );
    expect(typed).toMatchObject({ minAmount: '5,00', typedMarks: marks });
    expect(sessionWithPanel(typed, EMPTY_FILTER, marks)).not.toHaveProperty('typedMarks');
  });

  it('keeps panel choices and amounts, and never dates, Side or Sort', () => {
    const applied = {
      ...EMPTY_FILTER,
      currencies: ['CAD' as never],
      minAmount: '12',
      from: date(2026, 3, 1),
      side: 'income' as const,
      sort: 'largest' as const,
    };
    const read = panelFilterOf(sessionWithPanel(EMPTY_LEDGER_SESSION, applied, DEFAULT_MARKS));
    expect(read.currencies).toEqual(['CAD']);
    expect(read.minAmount).toBe('12');
    expect([read.from, read.side, read.sort]).toEqual([null, 'all', 'newest']);
  });

  it('drops stored Account choices only on one Account ledger', () => {
    const session = { ...EMPTY_LEDGER_SESSION, panel: 'account=acc-a&cur=CAD' };
    expect(panelFilterOf(session).accountIds).toEqual(['acc-a']);
    const one = panelFilterOf(session, true);
    expect(one.accountIds).toEqual([]);
    expect(one.currencies).toEqual(['CAD']);
  });
});

describe('the month and the filter', () => {
  const today = date(2026, 3, 15);

  it('follows today without a month and keeps a valid one', () => {
    expect(ledgerMonth(null, today)).toBe('2026-03-01');
    expect(ledgerMonth(periodOf('month', date(2026, 1, 20)), today)).toBe('2026-01-01');
  });

  it('ignores a period that is not a month', () => {
    expect(ledgerMonth(periodOf('year', date(2026, 1, 20)), today)).toBe('2026-03-01');
  });

  it('reads the whole month, oldest first', () => {
    const filter = ledgerFilter(EMPTY_FILTER, date(2026, 2, 1));
    expect([filter.from, filter.to, filter.sort]).toEqual(['2026-02-01', '2026-02-28', 'oldest']);
  });
});

describe('ledgerScope', () => {
  const top = { kind: 'one', bookId: HOME_BOOK_ID } as const;

  it('follows the top bar until a Book is stored', () => {
    expect(ledgerScope(null, top, [home, shop])).toBe(top);
  });

  it('uses a stored Book that still exists', () => {
    const stored = { kind: 'one', bookId: SHOP } as const;
    expect(ledgerScope(stored, top, [home, shop])).toBe(stored);
    expect(ledgerScope({ kind: 'all' }, top, [home])).toEqual({ kind: 'all' });
  });

  it('falls back to the top bar when the stored Book is gone', () => {
    expect(ledgerScope({ kind: 'one', bookId: SHOP }, top, [home])).toBe(top);
    expect(ledgerScope({ kind: 'all-except', bookId: SHOP }, top, [home])).toBe(top);
  });
});

describe('texts', () => {
  it('writes the heading with the entry count', () => {
    expect(ledgerHeading(date(2026, 3, 1), 12, null)).toBe(
      'March 2026 Monthly Spending List (12 entries)',
    );
    expect(ledgerHeading(date(2026, 3, 1), 1, null)).toBe(
      'March 2026 Monthly Spending List (1 entry)',
    );
  });

  it('says which basis the totals are in while Tax is on', () => {
    expect(ledgerHeading(date(2026, 3, 1), 7, 'full')).toBe(
      'March 2026 Monthly Spending List (7 entries, with tax)',
    );
    expect(ledgerHeading(date(2026, 3, 1), 1, 'pre-tax')).toBe(
      'March 2026 Monthly Spending List (1 entry, before tax)',
    );
  });

  it('counts the panel filters in the button', () => {
    expect(filtersLabel(0)).toBe('Filters');
    expect(filtersLabel(2)).toBe('Filters (2)');
  });
});
