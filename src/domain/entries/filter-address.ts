import { parseAccountId, type AccountId } from '../accounts/account';
import { parseBudgetId, type BudgetId } from '../budgets/budget';
import { parseCategoryId, type CategoryId } from '../categories/category';
import { parseGoalId, type GoalId } from '../goals/goal';
import { parseLoanId, type LoanId } from '../loans/loan';
import { parseCivilDate } from '../dates/civil-date';
import { parseCurrencyCode, type CurrencyCode } from '../money/currency-code';
import { oneOf } from '../one-of';
import type { Direction, EntryStatus } from './entry-facts';
import {
  ENTRY_SORTS,
  type EntryFilter,
  type EntryFilterType,
  type EntrySide,
} from './entry-filter';

const DIRECTION_WORDS: readonly (readonly [string, Direction])[] = [
  ['in', 'inflow'],
  ['out', 'outflow'],
];
const TYPE_WORDS: readonly (readonly [string, EntryFilterType])[] = [
  ['normal', 'normal'],
  ['upcoming', 'upcoming'],
  ['repeating', 'repeating'],
  ['subscription', 'subscription'],
  ['transfer', 'transfer'],
  ['correction', 'balance-correction'],
  ['loan', 'loan'],
  ['tax-payment', 'tax-settlement'],
];
const STATUS_WORDS: readonly (readonly [string, EntryStatus])[] = [
  ['paid', 'posted'],
  ['unpaid', 'scheduled'],
  ['skipped', 'skipped'],
];

function wordFor<T>(table: readonly (readonly [string, T])[], value: T): string {
  return table.find(([, v]) => v === value)?.[0] ?? '';
}

function readList<T>(params: URLSearchParams, key: string, read: (word: string) => T | null): T[] {
  const out: T[] = [];
  for (const word of params.getAll(key)) {
    const value = read(word);
    if (value !== null && !out.includes(value)) out.push(value);
  }
  return out;
}

const idOf =
  <T>(parse: (s: string) => { ok: true; value: T } | { ok: false }) =>
  (word: string): T | null => {
    const r = parse(word);
    return r.ok ? r.value : null;
  };

const lookup =
  <T>(table: readonly (readonly [string, T])[]) =>
  (word: string): T | null =>
    table.find(([w]) => w === word)?.[1] ?? null;

/**
 * The part of an Entry Filter that may live in the address (ADR 0018): ids,
 * choices and dates. Search text and amounts are never written. No leading `?`.
 */
export function filterToSearch(f: EntryFilter): string {
  const p = new URLSearchParams();
  for (const id of f.accountIds) p.append('account', id);
  for (const id of f.budgetIds) p.append('budget', id);
  for (const id of f.goalIds) p.append('goal', id);
  for (const id of f.loanIds) p.append('loan', id);
  for (const id of f.categoryIds) p.append('category', id);
  for (const id of f.subcategoryIds) p.append('sub', id);
  if (f.notTheseCategories) p.set('notcat', '1');
  if (f.noSubcategory) p.set('nosub', '1');
  if (f.noBudget) p.set('nobudget', '1');
  if (f.noGoal) p.set('nogoal', '1');
  if (f.noLoan) p.set('noloan', '1');
  if (f.taxedOnly) p.set('taxed', '1');
  if (f.from !== null) p.set('from', f.from);
  if (f.to !== null) p.set('to', f.to);
  if (f.side !== 'all') p.set('side', f.side);
  for (const d of f.directions) p.append('dir', wordFor(DIRECTION_WORDS, d));
  for (const t of f.types) p.append('type', wordFor(TYPE_WORDS, t));
  for (const s of f.statuses) p.append('status', wordFor(STATUS_WORDS, s));
  for (const c of f.currencies) p.append('cur', c);
  if (f.sort !== 'newest') p.set('sort', f.sort);
  return p.toString();
}

/** Reads what `filterToSearch` wrote; anything unknown or malformed is left unset. */
export function filterFromSearch(search: string): Partial<EntryFilter> {
  const p = new URLSearchParams(search);
  const out: { -readonly [K in keyof EntryFilter]?: EntryFilter[K] } = {};
  const accountIds: AccountId[] = readList(p, 'account', idOf(parseAccountId));
  const budgetIds: BudgetId[] = readList(p, 'budget', idOf(parseBudgetId));
  const goalIds: GoalId[] = readList(p, 'goal', idOf(parseGoalId));
  const loanIds: LoanId[] = readList(p, 'loan', idOf(parseLoanId));
  const categoryIds: CategoryId[] = readList(p, 'category', idOf(parseCategoryId));
  const subcategoryIds: CategoryId[] = readList(p, 'sub', idOf(parseCategoryId));
  const directions = readList(p, 'dir', lookup(DIRECTION_WORDS));
  const types = readList(p, 'type', lookup(TYPE_WORDS));
  const statuses = readList(p, 'status', lookup(STATUS_WORDS));
  const currencies: CurrencyCode[] = readList(p, 'cur', idOf(parseCurrencyCode));
  // jscpd:ignore-start -- L7 one line per filter key
  if (accountIds.length > 0) out.accountIds = accountIds;
  if (budgetIds.length > 0) out.budgetIds = budgetIds;
  if (goalIds.length > 0) out.goalIds = goalIds;
  if (loanIds.length > 0) out.loanIds = loanIds;
  if (categoryIds.length > 0) out.categoryIds = categoryIds;
  if (subcategoryIds.length > 0) out.subcategoryIds = subcategoryIds;
  if (directions.length > 0) out.directions = directions;
  if (types.length > 0) out.types = types;
  if (statuses.length > 0) out.statuses = statuses;
  if (currencies.length > 0) out.currencies = currencies;
  // jscpd:ignore-end
  if (p.get('notcat') === '1') out.notTheseCategories = true;
  if (p.get('nosub') === '1') out.noSubcategory = true;
  if (p.get('nobudget') === '1') out.noBudget = true;
  if (p.get('nogoal') === '1') out.noGoal = true;
  if (p.get('noloan') === '1') out.noLoan = true;
  if (p.get('taxed') === '1') out.taxedOnly = true;
  const from = parseCivilDate(p.get('from') ?? '');
  const to = parseCivilDate(p.get('to') ?? '');
  if (from.ok) out.from = from.value;
  if (to.ok) out.to = to.value;
  const side = p.get('side');
  if (side === 'income' || side === 'expense') out.side = side satisfies EntrySide;
  const sort = oneOf(ENTRY_SORTS, p.get('sort'));
  if (sort !== null) out.sort = sort;
  return out;
}
