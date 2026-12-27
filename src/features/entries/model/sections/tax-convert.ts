import {
  convertTaxFacts,
  type CurrencyInfo,
  type EntryTaxState,
  evaluateAmountExpression,
  formatMoneyDisplay,
  formatTaxRate,
  type FormattingSettings,
  type NumberMarks,
  resolvedPick,
} from '@/domain';

/** What the notice reads from the formatting context (`useFormatting`). */
interface ConvertFormatting {
  readonly settings: FormattingSettings;
  readonly marks: NumberMarks;
  readonly currencies: readonly CurrencyInfo[];
}

const ENDING = 'A transfer has no tax, so saving removes it.';

/** "This entry has [what]" with the tax in brackets only when it can be read. */
const notice = (what: string, bracket: string | null): string =>
  `This entry has ${what}${bracket === null ? '' : ` (${bracket})`}. ${ENDING}`;

/**
 * The plain warning on the Transfer form of an Entry that has tax (stories 75, 76, 79; O3):
 * a labelled rate as written, Custom % as "tax at 13%", a typed tax as "tax"; null with no tax.
 * A start pick reads as no tax: only a saved Entry converts, and it starts from its stored tax.
 */
export function taxConvertNotice(
  slice: unknown,
  amountText: string,
  currency: CurrencyInfo | null,
  formatting: ConvertFormatting,
): string | null {
  if (typeof slice !== 'object' || slice === null || !('pick' in slice)) return null;
  // The slice is the Tax section's own state (`taxSection`), erased to `unknown` by the registry.
  const state = slice as EntryTaxState;
  const info = currency ?? formatting.currencies[0];
  if (info === undefined) return null;
  const { marks, settings } = formatting;
  const amount = currency === null ? null : evaluateAmountExpression(amountText, info, marks);
  const facts = convertTaxFacts(
    resolvedPick(state, { bookKind: null, taxEnabled: false, defaultRate: null }),
    state.handText,
    amount?.ok === true ? amount.value.amount : null,
    info,
    marks,
  );
  if (facts === null) return null;
  const bracket = facts.tax === null ? null : formatMoneyDisplay(facts.tax, info, { settings });
  if (facts.display !== null) return notice(facts.display, bracket);
  if (facts.rate !== null) return notice(`tax at ${formatTaxRate(facts.rate, marks)}%`, bracket);
  return notice('tax', bracket);
}
