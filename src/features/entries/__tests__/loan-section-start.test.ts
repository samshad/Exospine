import { currencyRegistry } from '@/components/domain';
import { testEntry } from '@/db/testing';
import { testLoan } from '@/db/testing/loan-fixture';
import {
  type CivilDate,
  type CurrencyCode,
  DEFAULT_FORMATTING_SETTINGS,
  HOME_BOOK_ID,
  type MinorUnits,
} from '@/domain';
import { describe, expect, it } from 'vitest';

import { initialNewForm } from '../model/entry-form';
import { loanSection } from '../model/sections/loan';
import type { SectionContext, SectionCore } from '../model/sections/section-model';

const cad = currencyRegistry.find('CAD' as CurrencyCode);
if (!cad.ok) throw new Error('CAD');
const day = (value: string) => value as CivilDate;
const loan = testLoan({ id: 'l1' as never, name: 'Car loan' });
const ctx: SectionContext = {
  currency: cad.value,
  mainCurrency: null,
  currencyChoices: [],
  currencyByCode: () => cad.value,
  accounts: [],
  marks: { decimal: '.', thousands: ',' },
  settings: DEFAULT_FORMATTING_SETTINGS,
  today: day('2026-12-12'),
  loans: [{ loan, remaining: 100000, startDate: day('2026-12-01') }],
};
const PAYMENT = testEntry({
  id: 'p1' as never,
  kind: 'loan-payment',
  loanId: 'l1',
  amount: 2000 as MinorUnits,
  occurredOn: day('2026-12-05'),
});
const coreOn = (date: string): SectionCore => ({
  form: 'entry',
  core: {
    ...initialNewForm({ today: day('2026-12-12'), defaultAccountId: null, bookId: HOME_BOOK_ID }),
    amountText: '20',
    occurredOn: day(date),
  },
});
const noInterest = { interestText: '', interestCategoryId: null };
const slice = { loanId: 'l1', kind: 'loan-payment' as const, stored: PAYMENT, ...noInterest };

const fresh = { loanId: 'l1', kind: 'loan-payment' as const, stored: null, ...noInterest };

describe('a saved loan row moved before the Loan start (S1, text 36)', () => {
  it('says to pick a date on or after the start date', () => {
    expect(loanSection.validate(slice, coreOn('2026-11-30'), ctx)).toEqual({
      loanId: "Pick a date on or after the loan's start date.",
    });
  });

  it('accepts the start date itself and later days', () => {
    expect(loanSection.validate(slice, coreOn('2026-12-01'), ctx)).toEqual({});
    expect(loanSection.validate(slice, coreOn('2026-12-10'), ctx)).toEqual({});
  });
});

describe('a new loan row dated before the Loan start (item 13, text 36)', () => {
  it('says to pick a date on or after the start date, under the Loan picker', () => {
    expect(loanSection.validate(fresh, coreOn('2026-11-30'), ctx)).toEqual({
      loanId: "Pick a date on or after the loan's start date.",
    });
  });

  it('accepts the start date itself and later days', () => {
    expect(loanSection.validate(fresh, coreOn('2026-12-01'), ctx)).toEqual({});
  });
});
