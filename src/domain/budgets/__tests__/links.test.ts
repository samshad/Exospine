import { describe, expect, it } from 'vitest';
import {
  automaticBudgetsFor,
  budgetFitsEntry,
  dropUnfitLinks,
  fittingManualBudgets,
  type EntryFacts,
} from '../..';
import { day, EUR, standardEntry } from '../../__tests__/standard-entry-fixtures';
import { bookId, budget, budgetId, catId } from './budget-fixtures';

const facts = (
  over: Parameters<typeof standardEntry>[0] = {},
  kind = 'expense' as const,
): EntryFacts => ({
  entry: standardEntry(over),
  categoryKind: kind,
});

const trip = budget({ id: budgetId('trip'), kind: 'manual' });
const auto = budget({ id: budgetId('auto') });

describe('fittingManualBudgets (story 62)', () => {
  it('lists non-archived Manual Budgets of the same currency, Side and Book', () => {
    const list = [
      trip,
      budget({ id: budgetId('m2'), kind: 'manual', isArchived: true }),
      budget({ id: budgetId('m3'), kind: 'manual', currency: EUR }),
      budget({ id: budgetId('m4'), kind: 'manual', side: 'income' }),
      budget({ id: budgetId('m5'), kind: 'manual', bookId: bookId('biz') }),
      auto,
    ];
    expect(fittingManualBudgets(facts(), list).map((b) => b.id)).toEqual([trip.id]);
  });
  it('story 66: a Transfer has no Budget link', () => {
    expect(fittingManualBudgets(facts({ kind: 'transfer' }), [trip])).toEqual([]);
  });
  it('an Entry with no Category fits by its Direction', () => {
    const f: EntryFacts = { entry: standardEntry({ categoryId: null }), categoryKind: null };
    expect(fittingManualBudgets(f, [trip])).toEqual([trip]);
  });
});

describe('budgetFitsEntry', () => {
  it('checks Manual kind, currency, Side and Book, not archived', () => {
    expect(budgetFitsEntry(facts(), { ...trip, isArchived: true })).toBe(true);
    expect(budgetFitsEntry(facts(), auto)).toBe(false);
    expect(budgetFitsEntry(facts({ currency: EUR }), trip)).toBe(false);
    expect(budgetFitsEntry(facts({ bookId: bookId('biz') }), trip)).toBe(false);
    expect(budgetFitsEntry(facts({}, 'expense'), budget({ side: 'income' }))).toBe(false);
  });
});

describe('automaticBudgetsFor (story 64)', () => {
  const others = [
    trip,
    budget({ id: budgetId('a2'), includedCategoryIds: [], startDate: day('2026-12-01') }),
  ];
  it('lists the Automatic Budgets the Entry would count in, never Manual ones', () => {
    expect(automaticBudgetsFor(facts(), [auto, ...others]).map((b) => b.id)).toEqual([
      auto.id,
      budgetId('a2'),
    ]);
  });
  it('counts a scheduled Entry too', () => {
    expect(automaticBudgetsFor(facts({ status: 'scheduled' }), [auto])).toEqual([auto]);
  });
  it('leaves out an archived Automatic Budget', () => {
    expect(automaticBudgetsFor(facts(), [{ ...auto, isArchived: true }])).toEqual([]);
  });
  it('leaves out a Budget that would not count the Entry', () => {
    const fun = budget({ id: budgetId('fun'), excludedCategoryIds: [catId('food')] });
    expect(automaticBudgetsFor(facts(), [fun])).toEqual([]);
  });
  it('leaves out a Budget whose period does not hold the Entry date', () => {
    const later = budget({ id: budgetId('later'), startDate: day('2027-01-01') });
    const ended = budget({ id: budgetId('ended'), endDate: day('2026-06-30') });
    expect(automaticBudgetsFor(facts(), [later, ended])).toEqual([]);
  });
  it('keeps a Budget the Entry already excludes, so it can be un-excluded', () => {
    const f = facts({ excludedBudgetIds: [auto.id] });
    expect(automaticBudgetsFor(f, [auto])).toEqual([auto]);
  });
});

describe('dropUnfitLinks (story 65)', () => {
  it('keeps a Manual link that still fits', () => {
    const f = facts({ manualBudgetId: trip.id });
    expect(dropUnfitLinks(f, [trip])).toEqual({
      manualBudgetId: trip.id,
      excludedBudgetIds: [],
      removed: false,
    });
  });
  it('drops a Manual link that no longer fits and keeps the exclusions', () => {
    const f = facts({ manualBudgetId: trip.id, excludedBudgetIds: [auto.id], currency: EUR });
    expect(dropUnfitLinks(f, [trip, auto])).toEqual({
      manualBudgetId: null,
      excludedBudgetIds: [auto.id],
      removed: true,
    });
  });
  it('drops a link to a Budget that is gone', () => {
    const f = facts({ manualBudgetId: 'gone' });
    expect(dropUnfitLinks(f, [trip])).toMatchObject({ manualBudgetId: null, removed: true });
  });
  it('drops a link to an Automatic Budget (03 s2.5.3: only Manual Budgets link)', () => {
    const f = facts({ manualBudgetId: auto.id });
    expect(dropUnfitLinks(f, [auto])).toMatchObject({ manualBudgetId: null, removed: true });
  });
  it('removed is false when there was no link', () => {
    expect(dropUnfitLinks(facts(), [trip])).toMatchObject({ manualBudgetId: null, removed: false });
  });
  it('story 66: a Transfer loses its link', () => {
    const f = facts({ kind: 'transfer', manualBudgetId: trip.id });
    expect(dropUnfitLinks(f, [trip]).removed).toBe(true);
  });
});
