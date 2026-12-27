import { currencyRegistry } from '@/components/domain';
import { testCategory, testEntry } from '@/db/testing';
import {
  type Account,
  type AccountId,
  type CategoryId,
  type CivilDate,
  type CurrencyCode,
  type CurrencyInfo,
  DEFAULT_FORMATTING_SETTINGS,
  EMPTY_EQUIVALENT,
  type EquivalentDraft,
  HOME_BOOK_ID,
  type MinorUnits,
} from '@/domain';
import { describe, expect, it } from 'vitest';

import { type EntryForm, initialNewForm } from '../model/entry-form';
import { equivalentSection } from '../model/sections/equivalent';
import type { SectionContext, SectionCore } from '../model/sections/section-model';

const info = (code: string): CurrencyInfo => {
  const found = currencyRegistry.find(code as CurrencyCode);
  if (!found.ok) throw new Error(code);
  return found.value;
};
const cad = info('CAD');
const account = (id: string, currency: string): Account => ({
  id: id as AccountId,
  name: id,
  type: 'cash',
  last4: null,
  currency: currency as CurrencyCode,
  defaultBookId: null,
  colour: null,
  sortOrder: 0,
  isDefault: false,
  isClosed: false,
});
const cash = account('cash', 'CAD');
const usdCash = account('usd', 'USD');
const groceries = testCategory({ id: 'g' as CategoryId, name: 'Groceries' });

const ctx = (over: Partial<SectionContext> = {}): SectionContext => ({
  currency: cad,
  mainCurrency: 'CAD' as CurrencyCode,
  currencyChoices: [],
  currencyByCode: info,
  accounts: [cash, usdCash],
  marks: { decimal: '.', thousands: ',' },
  settings: DEFAULT_FORMATTING_SETTINGS,
  today: '2026-12-12' as CivilDate,
  ...over,
});
const startCtx = { currencyByCode: info, today: '2026-12-12' as CivilDate, isCopy: false };
const fresh = (): EntryForm =>
  initialNewForm({
    today: '2026-12-12' as CivilDate,
    defaultAccountId: cash.id,
    bookId: HOME_BOOK_ID,
  });
const core = (form: EntryForm = fresh()): SectionCore => ({ form: 'entry', core: form });
const usd = (amountText: string) => ({ amountText, currency: 'USD' as CurrencyCode });

describe('Equivalent section', () => {
  it('saves both parts of a set Equivalent', () => {
    expect(equivalentSection.patch(usd('7.25'), core(), null, ctx())).toEqual({
      equivalentAmount: 725,
      equivalentCurrency: 'USD',
    });
  });

  it('saves nothing when both are empty, and clears a stored one', () => {
    const stored = testEntry({
      accountId: cash.id,
      categoryId: groceries.id,
      equivalentAmount: 725 as MinorUnits,
      equivalentCurrency: 'USD' as CurrencyCode,
    });
    expect(equivalentSection.start(stored, startCtx)).toEqual(usd('7.25'));
    expect(equivalentSection.patch(EMPTY_EQUIVALENT, core(), null, ctx())).toEqual({
      equivalentAmount: null,
      equivalentCurrency: null,
    });
  });

  it('reads a stored Equivalent back into the draft', () => {
    const stored = testEntry({
      equivalentAmount: 725 as MinorUnits,
      equivalentCurrency: 'USD' as CurrencyCode,
    });
    expect(equivalentSection.start(stored, startCtx)).toEqual(usd('7.25'));
  });

  it('starts empty for no Entry, an Entry without one, or currencies it cannot read', () => {
    const none = testEntry({ equivalentAmount: null, equivalentCurrency: null });
    const set = testEntry({
      equivalentAmount: 725 as MinorUnits,
      equivalentCurrency: 'USD' as CurrencyCode,
    });
    expect(equivalentSection.start(null, startCtx)).toEqual(EMPTY_EQUIVALENT);
    expect(equivalentSection.start(none, startCtx)).toEqual(EMPTY_EQUIVALENT);
    expect(equivalentSection.start(set, { ...startCtx, currencyByCode: () => undefined })).toEqual(
      EMPTY_EQUIVALENT,
    );
  });

  it('puts each problem under the equivalent field', () => {
    const problem = (draft: EquivalentDraft) =>
      equivalentSection.validate(draft, core(), ctx()).equivalent;
    expect(problem({ amountText: '5', currency: null })).toBe(
      'Enter both an amount and a currency, or leave both empty.',
    );
    expect(problem({ amountText: '5', currency: 'CAD' as CurrencyCode })).toBe(
      'Choose a different currency from the entry.',
    );
    expect(problem(usd('0'))).toBe('Enter an amount above zero.');
    expect(problem(usd('1.234'))).toBe('USD amounts can have at most 2 decimals');
    expect(equivalentSection.validate(usd('7.25'), core(), ctx())).toEqual({});
  });

  it('clears the Equivalent currency when the Account clashes with it', () => {
    const before = core({ ...fresh(), accountId: cash.id });
    const after = core({ ...fresh(), accountId: usdCash.id });
    expect(equivalentSection.react?.(usd('9'), before, after, ctx())).toEqual({
      amountText: '9',
      currency: null,
    });
  });

  it('leaves the Equivalent alone when the Account did not change or is unknown', () => {
    const draft = usd('9');
    const same = core();
    expect(equivalentSection.react?.(draft, same, same, ctx())).toBe(draft);
    const gone = core({ ...fresh(), accountId: 'acct-gone' as AccountId });
    expect(equivalentSection.react?.(draft, same, gone, ctx())).toBe(draft);
  });

  it('is cleared by Save & add another and counts as an edit', () => {
    expect(equivalentSection.next?.(usd('9'))).toEqual(EMPTY_EQUIVALENT);
    expect(equivalentSection.dirty(usd('9'), EMPTY_EQUIVALENT)).toBe(true);
    expect(equivalentSection.dirty(EMPTY_EQUIVALENT, EMPTY_EQUIVALENT)).toBe(false);
  });

  it('hydrates and saves amount and equivalent using active NumberMarks', () => {
    const euroMarks = { decimal: ',', thousands: '.' };
    const usdInfo = { code: 'USD' as never, name: 'US Dollar', exponent: 2, isCustom: false };
    const stored = testEntry({
      equivalentAmount: 980 as never,
      equivalentCurrency: 'USD' as never,
    });
    const slice = equivalentSection.start(stored, {
      currencyByCode: () => usdInfo,
      marks: euroMarks,
      today: startCtx.today,
      isCopy: false,
    });
    expect(slice.amountText).toBe('9,80');
    const patched = equivalentSection.patch(
      slice,
      core(),
      null,
      ctx({ currencyByCode: () => usdInfo, marks: euroMarks }),
    );
    expect(patched.equivalentAmount).toBe(980);
  });
});
