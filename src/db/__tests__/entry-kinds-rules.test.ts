// @vitest-environment node
import {
  BULK_ACTIONS,
  budgetCounts,
  budgetFitsEntry,
  closePlanItems,
  countsInReturnTotals,
  currencyLookup,
  DEFAULT_ACCOUNT_ID,
  registryWithFallback,
  editorModeFor,
  EMPTY_FILTER,
  ENTRY_FILTER_TYPES,
  ENTRY_KINDS,
  type EntryFilterContext,
  entryMatchesFilter,
  goalLinkFits,
  goalSaved,
  mayHaveSchedule,
  planBulk,
  resolutionBlock,
  sideOf,
  TAXED_ENTRY_KINDS,
  toCountableEntry,
} from '@/domain';
import { parseImportKind } from '../../domain/csv/csv-parse-helpers';
import { describe, expect, it } from 'vitest';

import { testAccount } from '../testing/account-fixture';
import { testBudget } from '../testing/budget-fixture';
import { testGoal } from '../testing/goal-fixture';
import { EVERY_KIND, KIND_DECISIONS, ofKind, OTHER_ACCOUNT, realOfKind } from './entry-kinds-table';

const CASH = testAccount({ id: DEFAULT_ACCOUNT_ID, isDefault: true });
const ACCOUNTS = [CASH, testAccount({ id: OTHER_ACCOUNT, name: 'Other' })];
const BARE = testBudget();
const ALL = testBudget({
  countBalanceCorrections: true,
  countLoanEntries: true,
  countGoalDeposits: true,
});

const FILTER_CTX: EntryFilterContext = {
  accounts: new Map(),
  categories: new Map(),
  scope: { kind: 'all' },
  budgets: [],
  terms: [],
  bounds: new Map(),
  info: currencyLookup(registryWithFallback([])),
  partner: () => null,
};

describe('every kind of Entry has a decision (#706)', () => {
  it('lists each kind, and no other', () => {
    expect(Object.keys(KIND_DECISIONS).sort()).toEqual([...ENTRY_KINDS].sort());
  });

  it.each(EVERY_KIND)('%s: totals and the return', (kind, decided) => {
    const countable = toCountableEntry(ofKind(kind), 'expense');
    expect(sideOf(countable) !== null).toBe(decided.side);
    expect(countsInReturnTotals(countable)).toBe(decided.inReturn);
    expect((TAXED_ENTRY_KINDS as readonly string[]).includes(kind)).toBe(decided.taxed);
  });

  it.each(EVERY_KIND)('%s: a Budget with no Category chosen', (kind, decided) => {
    const counted = (budget: typeof BARE) => budgetCounts(budget, ofKind(kind), null, 'realized');
    expect({ bare: counted(BARE), all: counted(ALL) }).toEqual(decided.budget);
    const facts = { entry: ofKind(kind), categoryKind: null };
    expect(budgetFitsEntry(facts, testBudget({ kind: 'manual' }))).toBe(decided.budget.all);
  });

  it.each(EVERY_KIND)('%s: schedules', (kind, decided) => {
    const waiting = ofKind(kind, { status: 'scheduled' });
    const ctx = { accounts: ACCOUNTS, books: [], categories: [] };
    expect(mayHaveSchedule(kind)).toBe(decided.scheduled);
    expect(resolutionBlock([waiting], ctx)).toBe(decided.block);
    expect(budgetCounts(ALL, waiting, null, 'scheduled')).toBe(
      decided.scheduled && decided.budget.all,
    );
  });

  it.each(EVERY_KIND)('%s: closing its Account', (kind, decided) => {
    const [item] = closePlanItems(CASH, [ofKind(kind, { status: 'scheduled' })], ACCOUNTS);
    expect(item?.targets.length).toBe(decided.scheduled ? 1 : 0);
  });

  it.each(EVERY_KIND)('%s: the Entry type choices', (kind, decided) => {
    const shownBy = ENTRY_FILTER_TYPES.filter((type) =>
      entryMatchesFilter(ofKind(kind), { ...EMPTY_FILTER, types: [type] }, FILTER_CTX),
    );
    expect(shownBy).toEqual(decided.filterType === null ? [] : [decided.filterType]);
  });

  it.each(EVERY_KIND)('%s: once scheduled it is found by its schedule, never as Normal', (kind) => {
    const row = ofKind(kind, { status: 'scheduled', scheduleKind: 'upcoming' });
    const shown = (type: 'normal' | 'upcoming') =>
      entryMatchesFilter(
        row,
        { ...EMPTY_FILTER, statuses: ['scheduled'], types: [type] },
        FILTER_CTX,
      );
    expect({ normal: shown('normal'), upcoming: shown('upcoming') }).toEqual({
      normal: false,
      upcoming: true,
    });
  });

  it.each(EVERY_KIND)('%s: bulk actions', (kind, decided) => {
    const ctx = { accounts: ACCOUNTS, categories: [], pickedKind: null };
    const skipped = Object.fromEntries(
      BULK_ACTIONS.map((action) => [
        action,
        planBulk(action, [realOfKind(kind)], ctx).skipped[0]?.reason ?? null,
      ]),
    );
    expect(skipped).toEqual(decided.bulk);
  });

  it.each(EVERY_KIND)('%s: the editor, Goals and CSV import', (kind, decided) => {
    expect(editorModeFor(ofKind(kind), ACCOUNTS)).toBe(decided.editor);

    const goal = testGoal({ currency: CASH.currency });
    expect(goalLinkFits(kind, CASH.currency, goal)).toBe(decided.goal);
    const deposit = ofKind(kind, { goalId: goal.id, direction: 'inflow' });
    expect(goalSaved(goal, [deposit])).toBe(decided.goal ? deposit.amount : 0);

    const word = decided.csvWord ?? kind.replace('-', '_');
    const read = parseImportKind(word, 'v1', '');
    expect(read.ok ? read.value : null).toBe(decided.csvWord === null ? null : kind);
  });
});
