import {
  type CurrencyCode,
  type CurrencyInfo,
  type Direction,
  type Goal,
  goalLinkFits,
  takesOutWhenTurned,
} from '@/domain';

import { LINKS_REMOVED_TEXT } from '../budget-link-text';
import type { SectionContext, SectionCore, SectionModel, SectionSlices } from './section-model';

const GOAL_SECTION_ID = 'goal';

/** The context chip on an Entry that contributes to a Goal (03 §2.3.2 row 2). */
export const contributingChipText = (name: string): string => `Contributing to: ${name}`;
export const takingOutChipText = (name: string): string => `Taking out of: ${name}`;

/** The Entry's Goal link: the Goal's id, and which way a Transfer goes. */
export interface GoalSlice {
  goalId: string | null;
  /** A Transfer takes the money out of the Goal (`Entry.goalTakesOut`); unread without a Goal. */
  takesOut: boolean;
  /** The link the saved Entry had, in the Entry's currency; null when it had none. */
  stored: { goalId: string; currency: CurrencyCode } | null;
  /** A currency change dropped the link; the notice shows until the person picks again. */
  removed: boolean;
}

/** The sections' slices for an Entry being turned into a Transfer: the Goal's way starts from its money's direction. */
export function goalTurned(slices: SectionSlices, direction: Direction): SectionSlices {
  const slice = slices[GOAL_SECTION_ID] as GoalSlice | undefined;
  if (slice === undefined) return slices;
  const takesOut = takesOutWhenTurned({ goalId: slice.goalId, direction });
  return { ...slices, [GOAL_SECTION_ID]: { ...slice, takesOut } };
}

/** Back on the Entry form, which does not ask the way: the one it had stays, so it alone is no edit. */
export function goalTurnedBack(back: SectionSlices, carried: SectionSlices): SectionSlices {
  const had = back[GOAL_SECTION_ID] as GoalSlice | undefined;
  const slice = carried[GOAL_SECTION_ID] as GoalSlice | undefined;
  const slices = { ...back, ...carried };
  if (had === undefined || slice === undefined) return slices;
  return { ...slices, [GOAL_SECTION_ID]: { ...slice, takesOut: had.takesOut } };
}

/** The currency the form works in now: its Account's (a Transfer's From), else the editor's. */
function currencyOf(core: SectionCore, ctx: SectionContext): CurrencyCode {
  const id = core.form === 'entry' ? core.core.accountId : core.core.fromId;
  return ctx.accounts.find((a) => a.id === id)?.currency ?? ctx.currency.code;
}

const kindOfForm = (core: SectionCore) => (core.form === 'transfer' ? 'transfer' : 'standard');

/** The Goal the slice links to; undefined when none, or when it names no Goal (gone for good). */
function linkedGoal(slice: GoalSlice, ctx: SectionContext): Goal | undefined {
  return ctx.goals?.find((g) => g.id === slice.goalId);
}

/**
 * The currency of a new form with no Account picked: the linked Goal's, so the amount and the
 * link agree until an Account says otherwise; else the form's own.
 */
export function unpickedCurrency(slice: unknown, ctx: SectionContext): CurrencyInfo {
  const goalId = (slice as GoalSlice | undefined)?.goalId;
  if (!goalId) return ctx.currency;
  const goal = ctx.goals?.find((g) => g.id === goalId) ?? ctx.binnedGoals?.get(goalId);
  return goal === undefined ? ctx.currency : ctx.currencyByCode(goal.currency);
}

/**
 * How the link stands in a form of `code`. A saved row's own link stays while its currency does
 * (`fits`), except to a Goal that is gone for good.
 */
function linkState(
  slice: GoalSlice,
  kind: 'standard' | 'transfer',
  code: CurrencyCode,
  ctx: SectionContext,
): 'none' | 'fits' | 'unfit' | 'unread' | 'gone' {
  const { goalId, stored } = slice;
  if (goalId === null) return 'none';
  const goal = linkedGoal(slice, ctx) ?? ctx.binnedGoals?.get(goalId);
  if (goal === undefined) {
    return ctx.goals === undefined || ctx.binnedGoals === undefined ? 'unread' : 'gone';
  }
  const asSaved = stored?.goalId === goalId && stored.currency === code;
  return asSaved || goalLinkFits(kind, code, goal) ? 'fits' : 'unfit';
}

/** The linked Goal as the form shows it: none when the link does not fit its currency. */
export function shownGoal(
  slice: GoalSlice,
  code: CurrencyCode,
  ctx: SectionContext,
): Goal | undefined {
  return linkState(slice, 'standard', code, ctx) === 'unfit' ? undefined : linkedGoal(slice, ctx);
}

/** What the picker offers: open Goals in the form's currency, plus the linked one (even archived). */
export function goalChoices(
  slice: GoalSlice,
  core: SectionCore,
  ctx: SectionContext,
): readonly Goal[] | null {
  // A loan row takes no Goal link (plan §3 rule 6).
  if (ctx.goals === undefined || (ctx.loanKind ?? null) !== null) return null;
  const code = currencyOf(core, ctx);
  const fitting = ctx.goals.filter((g) => !g.isArchived && goalLinkFits(kindOfForm(core), code, g));
  const linked = shownGoal(slice, code, ctx);
  return linked !== undefined && !fitting.includes(linked) ? [linked, ...fitting] : fitting;
}

/** The Entry's Goal link (03 §2.3.2 row 13): one Goal an Entry or Transfer contributes to. */
export const goalSection: SectionModel<GoalSlice, 'goalId' | 'goalTakesOut', never> = {
  id: GOAL_SECTION_ID,
  forms: 'both',
  slot: 'details',
  row: 13,
  place: 1,
  fields: ['goalId', 'goalTakesOut'],
  focusTarget: '#entry-goal [role="combobox"]',
  start: (stored) => ({
    goalId: stored?.goalId ?? null,
    takesOut: stored?.goalTakesOut ?? false,
    stored: stored?.goalId ? { goalId: stored.goalId, currency: stored.currency } : null,
    removed: false,
  }),
  dirty: (slice, initial) =>
    slice.goalId !== initial.goalId ||
    (slice.goalId !== null && slice.takesOut !== initial.takesOut),
  validate: () => ({}),
  patch(slice, core, _answer, ctx) {
    // A loan row takes no Goal link; a link made before the Loan was picked goes.
    const goalTakesOut = slice.takesOut;
    if ((ctx.loanKind ?? null) !== null) return { goalId: null, goalTakesOut };
    // A link that does not fit, or names no Goal (02 line 327), is written as none.
    const state = linkState(slice, kindOfForm(core), currencyOf(core, ctx), ctx);
    const goalId = state === 'unfit' || state === 'gone' ? null : slice.goalId;
    return { goalId, goalTakesOut };
  },
  react(slice, before, after, ctx) {
    const now = currencyOf(after, ctx);
    if (now === currencyOf(before, ctx)) return slice;
    if (linkState(slice, kindOfForm(after), now, ctx) !== 'unfit') return slice;
    return { ...slice, goalId: null, removed: true };
  },
  next: (slice) => ({ ...slice, stored: null, removed: false }),
  // A form can also open on a currency the link does not fit, with no change for `react` to see.
  notice: (slice, ctx) =>
    slice.removed || linkState(slice, 'standard', ctx.currency.code, ctx) === 'unfit'
      ? LINKS_REMOVED_TEXT
      : null,
  // A Transfer (no direction) goes as its answer says, an Entry as its direction does.
  chip(slice, ctx, direction: Direction | null) {
    // No Goal is saved on a loan row, so no chip says one.
    if ((ctx.loanKind ?? null) !== null) return null;
    const linked = shownGoal(slice, ctx.currency.code, ctx);
    if (linked === undefined) return null;
    const out = direction === null ? slice.takesOut : direction === 'outflow';
    return (out ? takingOutChipText : contributingChipText)(linked.name);
  },
};
