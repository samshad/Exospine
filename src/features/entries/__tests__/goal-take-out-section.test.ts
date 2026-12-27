/** The Goal section's answer to "add to the Goal, or take out of it" (#704). */
import { currencyRegistry } from '@/components/domain';
import { testAccount, testEntry } from '@/db/testing';
import { testGoal } from '@/db/testing/goal-fixture';
import {
  type AccountId,
  type CivilDate,
  type CurrencyCode,
  DEFAULT_FORMATTING_SETTINGS,
  type Entry,
  HOME_BOOK_ID,
} from '@/domain';
import { render, screen } from '@testing-library/react';
import { createElement } from 'react';
import { describe, expect, it } from 'vitest';

import { GoalSectionView } from '../hooks/sections/GoalSectionView';
import type { EditorView } from '../model/entry-editor-mode';
import { initialNewForm } from '../model/entry-form';
import { goalSection } from '../model/sections/goal';
import type { SectionContext, SectionCore } from '../model/sections/section-model';

const cad = currencyRegistry.find('CAD' as CurrencyCode);
if (!cad.ok) throw new Error('CAD');
const today = '2026-12-12' as CivilDate;
const goal = testGoal({ name: 'Trip' });
const CHIP_IN = 'Contributing to: Trip';
const CHIP_OUT = 'Taking out of: Trip';

const ctx: SectionContext = {
  currency: cad.value,
  mainCurrency: null,
  currencyChoices: [],
  currencyByCode: () => cad.value,
  accounts: [testAccount({ id: 'cad' as AccountId })],
  marks: { decimal: '.', thousands: ',' },
  settings: DEFAULT_FORMATTING_SETTINGS,
  today,
  goals: [goal],
  binnedGoals: new Map(),
};

const transfer = { form: 'transfer', core: { fromId: 'cad' } } as unknown as SectionCore;
const entry: SectionCore = {
  form: 'entry',
  core: initialNewForm({ today, defaultAccountId: null, bookId: HOME_BOOK_ID }),
};

const startOf = (stored: Partial<Entry>) =>
  goalSection.start(testEntry(stored), {
    currencyByCode: () => undefined,
    today,
    isCopy: false,
  });
const saved = startOf({ goalId: goal.id, goalTakesOut: true });

describe('Goal section: taking out', () => {
  it('starts on what is stored, and a new form on adding', () => {
    expect(saved.takesOut).toBe(true);
    expect(
      goalSection.start(null, { currencyByCode: () => undefined, today, isCopy: false }),
    ).toMatchObject({ takesOut: false });
  });

  it('writes the Goal and the answer together', () => {
    expect(goalSection.fields).toEqual(['goalId', 'goalTakesOut']);
    expect(goalSection.patch(saved, transfer, null, ctx)).toEqual({
      goalId: goal.id,
      goalTakesOut: true,
    });
  });

  it('is dirty when only the answer changes, not without a Goal', () => {
    expect(goalSection.dirty({ ...saved, takesOut: false }, saved)).toBe(true);
    const none = { ...saved, goalId: null };
    expect(goalSection.dirty({ ...none, takesOut: false }, none)).toBe(false);
  });

  it('carries the answer to the next one', () => {
    expect(goalSection.next?.(saved)).toMatchObject({ takesOut: true });
  });

  it('says in the chip which way a Transfer goes', () => {
    expect(goalSection.chip?.(saved, ctx, null)).toBe(CHIP_OUT);
    expect(goalSection.chip?.({ ...saved, takesOut: false }, ctx, null)).toBe(CHIP_IN);
  });

  it('says in the chip that an expense takes out and money coming in adds', () => {
    const added = { ...saved, takesOut: false };
    expect(goalSection.chip?.(added, ctx, 'outflow')).toBe(CHIP_OUT);
    // Also a refund: its direction is inflow.
    expect(goalSection.chip?.(saved, ctx, 'inflow')).toBe(CHIP_IN);
  });

  // The form around it locks too; this is the section's own lock.
  it.each([
    ['none', false],
    ['closed-half', true],
    ['missing-half', true],
  ] as const)('locks the picker and the choice by the Transfer lock: %s', (lock, locked) => {
    const view = { mode: 'transfer', lock } as EditorView;
    const calls = { setSlice: () => undefined, setDate: () => undefined, resolve: null };
    const props = { slice: saved, errors: {}, core: transfer, view, ctx, ...calls };
    render(createElement(GoalSectionView, props));
    const controls = [
      screen.getByRole('combobox', { name: 'Goal' }),
      ...screen.getAllByRole('radio'),
    ];
    expect(controls.map((one) => one.matches(':disabled'))).toEqual([locked, locked, locked]);
  });

  it('shows no chip while a Loan is linked, as no Goal is saved then', () => {
    const linked: SectionContext = { ...ctx, loanKind: 'loan-payment' };
    expect(goalSection.chip?.(saved, linked, 'outflow')).toBeNull();
    expect(goalSection.patch(saved, entry, null, linked).goalId).toBeNull();
  });
});
