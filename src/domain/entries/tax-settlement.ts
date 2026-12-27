import { err, ok, type Result } from '../result';
import type { Entry } from './entry';
import {
  accountProblems,
  bookProblems,
  type EntryContext,
  entryFieldProblems,
  type EntryProblem,
  equivalentProblems,
} from './entry-validation';

/** What a payment to the tax office, or a refund from it, may not carry (#706). */
export type TaxSettlementProblem =
  | EntryProblem
  | 'kind-differs'
  | 'amount-not-positive'
  | 'status-not-posted'
  | 'category-not-allowed'
  | 'tax-not-allowed'
  | 'goal-not-allowed'
  | 'budget-not-allowed'
  | 'loan-not-allowed'
  | 'transfer-not-allowed'
  | 'repeat-not-allowed';

const TAX_KEYS = ['taxRateId', 'taxLabel', 'taxRate', 'taxAmount'] as const;
const REPEAT_KEYS = [
  'scheduleKind',
  'dueOn',
  'repeatEvery',
  'repeatUnit',
  'repeatEndOn',
  'seriesId',
  'seriesOn',
  'seriesDay',
] as const;

function refusedFields(entry: Entry): TaxSettlementProblem[] {
  const held: readonly (readonly [boolean, TaxSettlementProblem])[] = [
    [entry.kind !== 'tax-settlement', 'kind-differs'],
    [entry.amount === 0, 'amount-not-positive'],
    [entry.status !== 'posted', 'status-not-posted'],
    [entry.categoryId !== null || entry.subcategoryId !== null, 'category-not-allowed'],
    [TAX_KEYS.some((key) => entry[key] !== null) || entry.taxIsManual, 'tax-not-allowed'],
    [entry.goalId !== null, 'goal-not-allowed'],
    [entry.manualBudgetId !== null || entry.excludedBudgetIds.length > 0, 'budget-not-allowed'],
    [entry.loanId !== null, 'loan-not-allowed'],
    [entry.transferGroup !== null, 'transfer-not-allowed'],
    [
      REPEAT_KEYS.some((key) => entry[key] !== null) || entry.nextOccurrenceCreated,
      'repeat-not-allowed',
    ],
  ];
  return held.flatMap(([refused, problem]) => (refused ? [problem] : []));
}

/**
 * Every problem with a tax payment or refund (#706): money that moved on an Account, in neither
 * Income nor Expense. Money out is a payment, money in a refund. It is above zero, always Posted and has no
 * Category, tax, Goal, Budget, Loan or repeat.
 */
export function validateTaxSettlement(
  entry: Entry,
  ctx: Pick<EntryContext, 'accounts' | 'books' | 'stored'>,
): Result<Entry, readonly TaxSettlementProblem[]> {
  const problems: TaxSettlementProblem[] = [
    ...entryFieldProblems(entry),
    ...accountProblems(entry, ctx),
    ...bookProblems(entry, ctx),
    ...equivalentProblems(entry),
    ...refusedFields(entry),
  ];
  return problems.length === 0 ? ok(entry) : err(problems);
}
