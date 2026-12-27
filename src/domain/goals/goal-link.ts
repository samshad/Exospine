import type { Entry } from '../entries/entry';
import type { CurrencyCode } from '../money/currency-code';
import type { Goal } from './goal';

/**
 * Whether an Entry of `kind` in `currency` may link to `goal`: only a standard Entry or a Transfer
 * links to a Goal (a Loan row never does), and only in the Goal's own currency (plan §3 rule 6).
 */
export const goalLinkFits = (
  kind: Entry['kind'],
  currency: CurrencyCode,
  goal: Pick<Goal, 'currency'>,
): boolean => (kind === 'standard' || kind === 'transfer') && goal.currency === currency;
