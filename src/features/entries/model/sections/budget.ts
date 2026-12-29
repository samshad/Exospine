import { budgetChipText } from '@/shared/lib/chip-text';
import { sameMembers } from '@/shared/lib/list-sets';
import {
  automaticBudgetsFor,
  type Budget,
  directionFor,
  dropUnfitLinks,
  canExcludeMore,
  clampedMinorUnits,
  type BudgetEntry,
  type EntryFacts,
  fittingManualBudgets,
} from '@/domain';

import { LINKS_REMOVED_TEXT } from '../budget-link-text';
import type { EntryForm } from '../entry-form';
import type { SectionContext, SectionCore, SectionModel, SectionSlices } from './section-model';

/** The id the Budget slice travels under, and the key of its seed. */
export const BUDGET_SECTION_ID = 'budget';

/** The Entry's Budget links: one slice, both fields together (stories 62 to 65). */
export interface BudgetSlice {
  manualBudgetId: string | null;
  excludedBudgetIds: readonly string[];
  /** A change dropped the Manual link; the notice shows until the person edits the links. */
  removed: boolean;
}

/** The slices a New Entry opens with when it comes from a Budget's page (story 55). */
export function budgetSeed(manualBudgetId: string): SectionSlices {
  return {
    [BUDGET_SECTION_ID]: { manualBudgetId, excludedBudgetIds: [], removed: false },
  };
}

/** What the picker and the Exclude list offer. */
export interface BudgetChoices {
  /** Fitting Manual Budgets, plus the one already linked (even archived). */
  manual: readonly Budget[];
  /** The Automatic Budgets the Entry would count in. */
  automatic: readonly Budget[];
}

/** The Entry the form holds right now, as far as Budget links read it; null off the Entry form. */
function draftFacts(slice: BudgetSlice, core: SectionCore, ctx: SectionContext): EntryFacts | null {
  if (core.form !== 'entry' || ctx.categoryKind === undefined) return null;
  const form: EntryForm = core.core;
  const account = ctx.accounts.find((a) => a.id === form.accountId);
  const entry: BudgetEntry = {
    accountId: form.accountId,
    categoryId: form.categoryId,
    subcategoryId: form.subcategoryId,
    kind: 'standard',
    direction: directionFor(form.mode, form.isRefund),
    status: 'posted',
    currency: account?.currency ?? ctx.currency.code,
    occurredOn: form.occurredOn,
    bookId: form.bookId,
    loanId: null,
    goalId: null,
    manualBudgetId: slice.manualBudgetId,
    excludedBudgetIds: slice.excludedBudgetIds,
    // Only the yes or no is read, and this draft is always an ordinary Entry.
    amount: clampedMinorUnits(0n),
    loanInterestAmount: null,
  };
  return { entry, categoryKind: ctx.categoryKind(entry) };
}

/** The choices the section offers; null while the Budgets or Categories have not loaded. */
export function budgetChoices(
  slice: BudgetSlice,
  core: SectionCore,
  ctx: SectionContext,
): BudgetChoices | null {
  const facts = draftFacts(slice, core, ctx);
  // A loan row takes no Budget link (plan §3 rule 6).
  if (facts === null || ctx.budgets === undefined || (ctx.loanKind ?? null) !== null) return null;
  const linked = ctx.budgets.find((b) => b.id === slice.manualBudgetId);
  const fitting = fittingManualBudgets(facts, ctx.budgets);
  return {
    manual: linked !== undefined && !fitting.includes(linked) ? [linked, ...fitting] : fitting,
    automatic: automaticBudgetsFor(facts, ctx.budgets),
  };
}

/** The slice with `id` (un)excluded; an Entry excludes at most the cap of Budgets. */
export function toggleExcluded(slice: BudgetSlice, id: string): BudgetSlice {
  const has = slice.excludedBudgetIds.includes(id);
  if (!has && !canExcludeMore(slice.excludedBudgetIds)) return slice;
  const excludedBudgetIds = has
    ? slice.excludedBudgetIds.filter((one) => one !== id)
    : [...slice.excludedBudgetIds, id];
  return { ...slice, excludedBudgetIds, removed: false };
}

/** The Manual link that survives the form's current Account, Side and Book. */
function keptLink(slice: BudgetSlice, core: SectionCore, ctx: SectionContext) {
  const facts = draftFacts(slice, core, ctx);
  if (facts === null || ctx.budgets === undefined)
    return { manualBudgetId: slice.manualBudgetId, removed: false };
  const { manualBudgetId, removed } = dropUnfitLinks(facts, ctx.budgets);
  return { manualBudgetId, removed };
}

/** The Entry's Budget links (03 §2.3.2 row 13): one Manual link and the Automatic Budgets it stays out of. */
export const budgetSection: SectionModel<
  BudgetSlice,
  'manualBudgetId' | 'excludedBudgetIds',
  never
> = {
  id: 'budget',
  forms: 'entry',
  slot: 'details',
  row: 13,
  place: 0,
  fields: ['manualBudgetId', 'excludedBudgetIds'],
  focusTarget: '#entry-budget [role="combobox"]',
  start: (stored) => ({
    manualBudgetId: stored?.manualBudgetId ?? null,
    excludedBudgetIds: stored?.excludedBudgetIds ?? [],
    removed: false,
  }),
  dirty: (slice, initial) =>
    slice.manualBudgetId !== initial.manualBudgetId ||
    !sameMembers(slice.excludedBudgetIds, initial.excludedBudgetIds),
  // The link rule runs in `validateStandardEntry` (02 §4.1.5); Save never blocks on a stale link.
  validate: () => ({}),
  patch(slice, core, _answer, ctx) {
    // A loan row takes no Budget link; links made before the Loan was picked go.
    if ((ctx.loanKind ?? null) !== null) return { manualBudgetId: null, excludedBudgetIds: [] };
    return {
      manualBudgetId: keptLink(slice, core, ctx).manualBudgetId,
      excludedBudgetIds: [...slice.excludedBudgetIds],
    };
  },
  react(slice, before, after, ctx) {
    if (slice.manualBudgetId === null || before.form !== 'entry' || after.form !== 'entry') {
      return slice;
    }
    const [a, b] = [before.core, after.core];
    if (
      a.accountId === b.accountId &&
      a.mode === b.mode &&
      a.isRefund === b.isRefund &&
      a.bookId === b.bookId &&
      a.categoryId === b.categoryId
    ) {
      return slice;
    }
    const kept = keptLink(slice, after, ctx);
    return kept.removed ? { ...slice, manualBudgetId: null, removed: true } : slice;
  },
  next: (slice) => ({
    manualBudgetId: slice.manualBudgetId,
    excludedBudgetIds: [],
    removed: false,
  }),
  notice: (slice) => (slice.removed ? LINKS_REMOVED_TEXT : null),
  chip(slice, ctx) {
    if (slice.manualBudgetId === null) return null;
    const linked = ctx.budgets?.find((b) => b.id === slice.manualBudgetId);
    return linked === undefined ? null : budgetChipText(linked.name);
  },
};
