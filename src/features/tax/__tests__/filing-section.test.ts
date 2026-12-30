import { describe, expect, it } from 'vitest';

import { type FilingSlot, quarterOf, type TaxFiling } from '@/domain';

import { filing } from '../../../domain/tax/__tests__/tax-filing-fixture';
import { date, home, old, shop, studio } from '../../../domain/tax/__tests__/tax-period-fixtures';
import { filingSectionOf } from '../model/filing-section';
import { markFiledText } from '../model/filing-texts';

const Q3 = quarterOf(date('2026-07-01'));
const slot = (over: Partial<FilingSlot> = {}): FilingSlot => ({
  period: Q3,
  pick: 'all',
  status: 'none',
  books: [home, studio, shop],
  filings: [],
  filtersCount: 0,
  blocks: null,
  today: date('2026-10-15'),
  ...over,
});
const q3 = (over: Partial<TaxFiling> = {}) => filing('q3', '2026-07-01', '2026-09-30', over);
const july = filing('jul', '2026-07-01', '2026-07-31');

describe('filingSectionOf', () => {
  it('offers the button for a period that is not filed, and for a partly filed one', () => {
    expect(filingSectionOf(slot())).toEqual({
      state: 'ready',
      button: 'mark',
      own: [],
      others: [],
    });
    expect(filingSectionOf(slot({ status: 'partly-filed', filings: [july] }))).toEqual({
      state: 'ready',
      button: 'mark',
      own: [],
      others: [july],
    });
  });

  it('keeps the button when other filings cover all of the period', () => {
    const others = [july, filing('rest', '2026-08-01', '2026-09-30')];
    expect(filingSectionOf(slot({ status: 'filed', filings: others }))).toEqual({
      state: 'covered',
      button: 'mark',
      own: [],
      others,
    });
  });

  it('has no button with a filing of exactly this period, begun or not', () => {
    const own = q3();
    const found = { state: 'own', button: null, own: [own], others: [] };
    expect(filingSectionOf(slot({ status: 'filed', filings: [own] }))).toEqual(found);
    expect(
      filingSectionOf(slot({ status: 'filed', filings: [own], today: date('2026-06-30') })),
    ).toEqual(found);
  });

  it.each([
    ['2026-06-30', 'not-begun', null],
    ['2026-07-01', 'ready', 'mark'],
    ['2026-10-01', 'ready', 'mark'],
  ])('on %s the period is %s', (today, state, button) => {
    expect(filingSectionOf(slot({ today: date(today) }))).toMatchObject({ state, button });
  });

  it.each(['ready', 'covered'])(
    'gives way to Home before extra filters, in the %s state',
    (state) => {
      const status = state === 'covered' ? 'filed' : 'none';
      expect(filingSectionOf(slot({ status, filtersCount: 2 }))).toMatchObject({
        state,
        button: 'filters',
      });
      expect(filingSectionOf(slot({ status, pick: 'home', filtersCount: 2 }))).toMatchObject({
        state,
        button: 'home',
      });
    },
  );

  it('is not there while the status is not known', () => {
    expect(filingSectionOf(slot({ status: null, filings: [q3()] }))).toBeNull();
  });

  it('is not there with no business Book, and is with only an archived one', () => {
    expect(filingSectionOf(slot({ books: [home] }))).toBeNull();
    expect(filingSectionOf(slot({ books: [home, old] }))).toMatchObject({ button: 'mark' });
  });

  it('names custom dates that are a whole quarter as the quarter', () => {
    const dates = { periodStart: date('2026-01-01'), periodEnd: date('2026-03-31') };
    expect(markFiledText(dates)).toBe('Mark Q1 2026 as Filed');
  });
});
