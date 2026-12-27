import {
  DEFAULT_MARKS,
  defaultTaxRate,
  ENTRY_TAX_FIELDS,
  entryTaxFigures,
  type EntryTaxState,
  NO_TAX_FIELDS,
  resolvedPick,
  sameEntryTax,
  startEntryTax,
  taxFieldsOnSave,
  type TaxPick,
  taxProblemErrors,
  withAmountChanged,
} from '@/domain';
import { TAX_EXCEEDS_TEXT } from '@/shared/lib/tax-exceeds-text';
import { TAX_INVALID_TEXT } from '@/shared/lib/tax-invalid-text';

import { amountOf } from './loan';
import type { SectionContext, SectionCore, SectionModel } from './section-model';

type ResolvedPick = Exclude<TaxPick, { kind: 'start' }>;

/** The pick the section shows: a start pick settled through the start rule for the form's Book. */
export function shownPick(
  slice: EntryTaxState,
  core: SectionCore,
  ctx: SectionContext,
): ResolvedPick {
  return resolvedPick(slice, {
    bookKind: core.form === 'entry' ? (ctx.bookKind?.(core.core.bookId) ?? null) : null,
    taxEnabled: ctx.taxEnabled === true,
    defaultRate: defaultTaxRate(ctx.taxRates ?? []),
  });
}

/** A loan row takes no tax; a stored Entry that is not a standard one keeps what it has. */
export const stepsAside = (slice: EntryTaxState, ctx: SectionContext): boolean =>
  (ctx.loanKind ?? null) !== null || (slice.stored !== null && slice.stored.kind !== 'standard');

/** Which Tax Rate an Entry carries (02 §4.9): one slice, five stored fields (ADR 0040). */
export const taxSection: SectionModel<EntryTaxState, (typeof ENTRY_TAX_FIELDS)[number], never> = {
  id: 'tax',
  forms: 'entry',
  slot: 'details',
  row: 12,
  place: 0,
  fields: ENTRY_TAX_FIELDS,
  focusTarget: '#entry-tax-rate, #entry-tax-amount',
  errorTargets: { taxRate: '#entry-tax-rate', taxAmount: '#entry-tax-amount' },
  start: (stored, ctx) =>
    startEntryTax(
      stored,
      stored === null ? undefined : ctx.currencyByCode(stored.currency),
      ctx.marks ?? DEFAULT_MARKS,
    ),
  dirty: (slice, initial) => !sameEntryTax(slice, initial),
  validate(slice, core, ctx) {
    if (stepsAside(slice, ctx)) return {};
    const amount = amountOf(core, ctx);
    if (amount === null) return {};
    const figures = entryTaxFigures(
      shownPick(slice, core, ctx),
      slice.handText,
      amount,
      ctx.currency,
      ctx.marks,
    );
    return figures.ok
      ? {}
      : taxProblemErrors(figures.error, ctx.currency, ctx.marks, {
          invalid: TAX_INVALID_TEXT,
          exceeds: TAX_EXCEEDS_TEXT,
        });
  },
  react(slice, before, after) {
    const changed =
      before.form === 'entry' &&
      after.form === 'entry' &&
      before.core.amountText !== after.core.amountText;
    return changed ? withAmountChanged(slice) : slice;
  },
  patch(slice, core, _answer, ctx) {
    if ((ctx.loanKind ?? null) !== null) return NO_TAX_FIELDS;
    const { stored } = slice;
    const amount = amountOf(core, ctx) ?? stored?.amount ?? null;
    if (amount === null) return NO_TAX_FIELDS;
    return taxFieldsOnSave(slice, shownPick(slice, core, ctx), amount, ctx.currency, ctx.marks);
  },
};
