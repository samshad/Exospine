import { describe, expect, it } from 'vitest';

import {
  type CategoryId,
  type CivilDate,
  type CurrencyCode,
  currencyInfoFor,
  DEFAULT_FORMATTING_SETTINGS,
  type MinorUnits,
} from '..';
import { refusedLaterText } from '../refused-later-text';
import type { Refusal, RefusedItem } from '../refused-write';

const ENTRY = {
  type: 'entry',
  title: 'Costco run',
  amount: 4500 as MinorUnits,
  currency: 'CAD' as CurrencyCode,
  occurredOn: '2026-12-24' as CivilDate,
  categoryId: 'groceries' as CategoryId,
  transferGroup: null,
} as const satisfies RefusedItem;

const say = (item: RefusedItem, rest: Partial<Refusal> = {}) =>
  refusedLaterText(
    { code: 'account-gone', item, others: 0, ...rest },
    {
      settings: DEFAULT_FORMATTING_SETTINGS,
      findCurrency: currencyInfoFor,
      categoryName: (id) => (id === 'groceries' ? 'Groceries' : null),
    },
  );
const GONE = 'Its account no longer exists. Please check it and try again.';

describe('what a change refused later says', () => {
  it('names an Entry by title, amount and date, and gives the reason', () => {
    expect(say(ENTRY)).toBe(`Not saved: Costco run, $45.00 CAD, Dec 24. ${GONE}`);
  });

  it('counts what else was not saved', () => {
    expect(say(ENTRY, { others: 1200 })).toBe(
      `Not saved: Costco run, $45.00 CAD, Dec 24, and 1,200 more. ${GONE}`,
    );
  });

  it('names an Entry without a title as the lists do', () => {
    const untitled = { ...ENTRY, title: '' };
    expect(say(untitled)).toContain('Not saved: Groceries, $45.00 CAD');
    expect(say({ ...untitled, categoryId: 'gone' as CategoryId })).toContain('No category, ');
    expect(say({ ...untitled, categoryId: null })).toContain('Not saved: No category, ');
  });

  it('names a Loan by its name, without an amount', () => {
    expect(say({ type: 'loan', name: 'Car' })).toBe(`Not saved: Car. ${GONE}`);
    expect(say({ type: 'loan', name: 'Car' }, { others: 2 })).toContain('Car, and 2 more. ');
  });

  it('names a half of a Transfer by its title, else "Transfer"', () => {
    const half = { ...ENTRY, categoryId: null, transferGroup: 't' };
    expect(say(half, { code: 'transfer-broken' })).toBe(
      'Not saved: Costco run, $45.00 CAD, Dec 24. The two sides of the transfer would no longer match. Please check it and try again.',
    );
    expect(say({ ...half, title: '' })).toContain('Not saved: Transfer, $45.00 CAD');
  });
});
