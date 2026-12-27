/** Which Goal link the form writes (#700). */
import { currencyRegistry } from '@/components/domain';
import { testAccount, testEntry } from '@/db/testing';
import { testGoal } from '@/db/testing/goal-fixture';
import {
  type AccountId,
  type CivilDate,
  type CurrencyCode,
  DEFAULT_FORMATTING_SETTINGS,
  HOME_BOOK_ID,
} from '@/domain';
import { describe, expect, it } from 'vitest';

import { initialNewForm } from '../model/entry-form';
import { type GoalSlice, goalSection, unpickedCurrency } from '../model/sections/goal';
import type { SectionContext, SectionCore } from '../model/sections/section-model';

const cad = currencyRegistry.find('CAD' as CurrencyCode);
if (!cad.ok) throw new Error('CAD');
const today = '2026-12-12' as CivilDate;
const goal = testGoal({ currency: 'EUR' as CurrencyCode });
const account = (id: string, currency: string) =>
  testAccount({ id: id as AccountId, currency: currency as CurrencyCode });

const context = (known: 'live' | 'binned' | 'gone' | 'unread'): SectionContext => ({
  currency: cad.value,
  mainCurrency: null,
  currencyChoices: [],
  currencyByCode: () => cad.value,
  accounts: [account('cad', 'CAD'), account('eur', 'EUR')],
  marks: { decimal: '.', thousands: ',' },
  settings: DEFAULT_FORMATTING_SETTINGS,
  today,
  ...(known === 'unread' ? {} : { goals: known === 'live' ? [goal] : [] }),
  ...(known === 'unread'
    ? {}
    : { binnedGoals: new Map(known === 'binned' ? [[goal.id, goal]] : []) }),
});

const on = (accountId: string): SectionCore => ({
  form: 'entry',
  core: {
    ...initialNewForm({ today, defaultAccountId: null, bookId: HOME_BOOK_ID }),
    accountId: accountId as AccountId,
  },
});

/** The slice of a saved Entry on a CAD Account that holds the link. */
const saved = goalSection.start(testEntry({ goalId: goal.id }), {
  currencyByCode: () => undefined,
  today,
  isCopy: false,
});
/** The slice of a New Entry with the Goal picked. */
const picked: GoalSlice = { goalId: goal.id, takesOut: false, stored: null, removed: false };
const written = (slice: GoalSlice, accountId: string, ctx: SectionContext) =>
  goalSection.patch(slice, on(accountId), null, ctx).goalId;

describe('Goal section', () => {
  it.each(['live', 'binned'] as const)('keeps a stored link that does not fit: %s', (known) => {
    expect(written(saved, 'cad', context(known))).toBe(goal.id);
  });

  it('writes none for a stored link to a Goal that is gone for good', () => {
    expect(written(saved, 'cad', context('gone'))).toBeNull();
  });

  it.each(['live', 'binned'] as const)('writes a new link only where it fits: %s', (known) => {
    expect(written(picked, 'cad', context(known))).toBeNull();
    expect(written(picked, 'eur', context(known))).toBe(goal.id);
  });

  it('leaves the link while the Goals are not read', () => {
    expect(written(picked, 'cad', context('unread'))).toBe(goal.id);
  });

  it.each(['live', 'binned'] as const)('drops the link on a change of currency: %s', (known) => {
    const ctx = context(known);
    const slice = { ...picked, stored: { goalId: goal.id, currency: 'EUR' as CurrencyCode } };
    const next = goalSection.react?.(slice, on('eur'), on('cad'), ctx);
    expect(next).toMatchObject({ goalId: null, removed: true });
  });

  it('keeps a binned link while the currency stays', () => {
    const next = goalSection.react?.(picked, on('cad'), on('cad'), context('binned'));
    expect(next).toBe(picked);
  });
});

describe('the currency with no Account picked', () => {
  const eur = { ...cad.value, code: goal.currency };
  const currencyWith = (known: 'live' | 'binned' | 'gone' | 'unread', goalId: string | null) =>
    unpickedCurrency(
      { goalId, stored: null, removed: false },
      { ...context(known), currencyByCode: () => eur },
    ).code;

  it.each(['live', 'binned'] as const)('is the Goal currency: %s', (known) => {
    expect(currencyWith(known, goal.id)).toBe('EUR');
  });

  it.each(['gone', 'unread'] as const)('is the form currency for a Goal not found: %s', (known) => {
    expect(currencyWith(known, goal.id)).toBe('CAD');
  });

  it('is the form currency with no link', () => {
    expect(currencyWith('live', null)).toBe('CAD');
  });
});
