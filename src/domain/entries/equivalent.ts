import { err, ok, type Result } from '../result';
import type { Account } from '../accounts/account';
import type { ExpressionError } from '../money/amount-expression';
import type { NumberMarks } from '../money/amount-text';
import { parseAmount } from '../money/amount-text';
import type { CurrencyCode } from '../money/currency-code';
import type { CurrencyInfo } from '../money/currency-registry';
import type { Money } from '../money/money';

/** What the Equivalent fields hold while the person types: text and a currency, either may be empty. */
export interface EquivalentDraft {
  readonly amountText: string;
  readonly currency: CurrencyCode | null;
}

export const EMPTY_EQUIVALENT: EquivalentDraft = { amountText: '', currency: null };

export type EquivalentProblem =
  | 'half-set'
  | 'same-currency'
  | 'not-positive'
  | { readonly kind: 'amount'; readonly code: ExpressionError };

/** What makes an Equivalent one that cannot be right, typed or imported. */
export function equivalentProblem(
  equivalent: Money,
  entryCurrency: CurrencyCode,
): 'same-currency' | 'not-positive' | null {
  if (equivalent.currency === entryCurrency) return 'same-currency';
  return equivalent.amount <= 0 ? 'not-positive' : null;
}

/**
 * Reads the Equivalent: both empty is no Equivalent (null); both set must be a
 * positive amount in a currency other than the Entry's own.
 */
export function parseEquivalent(
  draft: EquivalentDraft,
  entryCurrency: CurrencyCode,
  currencyInfo: (code: CurrencyCode) => CurrencyInfo,
  marks?: NumberMarks,
): Result<Money | null, EquivalentProblem> {
  const textEmpty = draft.amountText.trim() === '';
  if (textEmpty && draft.currency === null) return ok(null);
  if (textEmpty || draft.currency === null) return err('half-set');
  const amount = parseAmount(draft.amountText, currencyInfo(draft.currency), marks);
  if (amount.ok) {
    const equivalent = { amount: amount.value, currency: draft.currency };
    const problem = equivalentProblem(equivalent, entryCurrency);
    return problem === null ? ok(equivalent) : err(problem);
  }
  // The Entry's own currency is named before anything about the amount.
  if (draft.currency === entryCurrency) return err('same-currency');
  if (amount.error === 'negative') return err('not-positive');
  return err({ kind: 'amount', code: amount.error });
}

/** An Account in the Equivalent's currency would make it the Entry's own, so the currency is cleared. */
export function keepEquivalentOnAccountChange(
  draft: EquivalentDraft,
  account: Account,
): EquivalentDraft {
  if (draft.currency !== account.currency) return draft;
  return { ...draft, currency: null };
}

/** The currencies on offer for an Equivalent: all but the Entry's own. */
export function equivalentCurrencies(
  all: readonly CurrencyCode[],
  entryCurrency: CurrencyCode,
): CurrencyCode[] {
  return all.filter((code) => code !== entryCurrency);
}
