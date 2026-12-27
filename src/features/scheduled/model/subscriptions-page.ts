import {
  compareCivilDates,
  type CivilDate,
  type CurrencyCode,
  type Entry,
  dueDateOf,
  isTooLarge,
  mainCurrencyFirst,
  monthlyEquivalent,
  repeatText,
  type ScheduleKind,
  seriesTotals,
  type TotalAmount,
} from '@/domain';

import {
  buildScheduledGroups,
  canFallDue,
  type ScheduledLookups,
  type ScheduledPageData,
  type WaitingItem,
} from './scheduled-page';
import { aMonthText, inNext12MonthsText, nextDueText } from './subscriptions-texts';

/** The kinds this page lists and "Pay Subscriptions" pays (Q16). */
export const SERIES_KINDS: readonly ScheduleKind[] = ['repeating', 'subscription'];

/** A money amount as text in a currency; a total too large to count reads the shared text. */
export type MoneyText = (amount: TotalAmount, currency: CurrencyCode) => string;

/** One Series row: the shared waiting item and the figures this page adds. */
export interface SeriesItem {
  readonly item: WaitingItem;
  /** "Every 1 month"; empty when the rule is missing. */
  readonly repeatText: string;
  /** "$12.00 a month". */
  readonly monthlyText: string;
  /** "Next due Dec 10, 2026". */
  readonly nextDueText: string;
  /** Due today or earlier: "Pay" or "Receive" shows (story 96). */
  readonly due: boolean;
  /** The monthly equivalent in Minor Units, for ordering and totals. */
  readonly monthly: TotalAmount;
}

/** One currency: headline totals over the costs, then the costs and the Income line. */
export interface CurrencyGroup {
  readonly currency: CurrencyCode;
  readonly monthlyText: string;
  readonly next12Text: string;
  readonly costs: readonly SeriesItem[];
  readonly income: readonly SeriesItem[];
  /** "$3,000.00 a month" on the Income line. */
  readonly incomeText: string;
}

/** What the Subscriptions page shows: the Scheduled page's load state and actions, by currency. */
export interface SubscriptionsPageData extends Pick<
  ScheduledPageData,
  'status' | 'retry' | 'books' | 'emptyText' | 'onResolve' | 'payAll' | 'payAllDisabled'
> {
  readonly groups: readonly CurrencyGroup[];
}

export interface SubscriptionsContext {
  readonly today: CivilDate;
  readonly main: CurrencyCode | null;
  readonly lookups: ScheduledLookups;
  readonly money: MoneyText;
}

/** A total shown as "[amount] [suffix]", or just the shared too-large text. */
function figure(
  value: TotalAmount,
  currency: CurrencyCode,
  money: MoneyText,
  suffix: (amount: string) => string,
): string {
  const text = money(value, currency);
  return isTooLarge(value) ? text : suffix(text);
}

/** Heaviest monthly cost first; a too-large figure is heaviest; then title and id. */
function compareWeight(a: SeriesItem, b: SeriesItem): number {
  const rank = (item: SeriesItem) => (isTooLarge(item.monthly) ? Infinity : item.monthly);
  const byWeight = rank(b) - rank(a);
  if (byWeight !== 0 && !Number.isNaN(byWeight)) return byWeight;
  return (
    a.item.entry.title.localeCompare(b.item.entry.title) ||
    a.item.entry.id.localeCompare(b.item.entry.id)
  );
}

function seriesItem(item: WaitingItem, ctx: SubscriptionsContext): SeriesItem {
  const { entry } = item;
  const monthly = monthlyEquivalent(entry.amount, entry.repeatEvery, entry.repeatUnit);
  return {
    item,
    repeatText:
      entry.repeatEvery === null || entry.repeatUnit === null
        ? ''
        : repeatText(entry.repeatEvery, entry.repeatUnit),
    monthlyText: figure(monthly, entry.currency, ctx.money, aMonthText),
    nextDueText: nextDueText(dueDateOf(entry)),
    due: compareCivilDates(dueDateOf(entry), ctx.today) <= 0,
    monthly,
  };
}

function groupOf(
  currency: CurrencyCode,
  items: readonly SeriesItem[],
  ctx: SubscriptionsContext,
): CurrencyGroup {
  const costs = items.filter((one) => one.item.entry.direction === 'outflow');
  const income = items.filter((one) => one.item.entry.direction === 'inflow');
  // A Transfer or a waiting Balance Correction is listed with the costs but never counted.
  const totals = seriesTotals(
    items.map((one) => one.item.entry),
    ctx.today,
  );
  return {
    currency,
    monthlyText: figure(totals.monthly, currency, ctx.money, aMonthText),
    next12Text: figure(totals.next12, currency, ctx.money, inNext12MonthsText),
    costs: [...costs].sort(compareWeight),
    income: [...income].sort(compareWeight),
    incomeText: figure(totals.incomeMonthly, currency, ctx.money, aMonthText),
  };
}

/**
 * Every waiting Subscription and Repeating Series by currency, Main Currency first. The headline
 * monthly and next-12-months totals count costs only, so an income never cancels a rent; each
 * Series counts its real dates in the next 12 months (end date and month-end rules included).
 */
export function buildSubscriptionGroups(
  entries: readonly Entry[],
  ctx: SubscriptionsContext,
): CurrencyGroup[] {
  const items = buildScheduledGroups(entries, ctx.today, ctx.lookups)
    .flatMap((group) => group.items)
    .map((item) => seriesItem(item, ctx));
  const currencies = mainCurrencyFirst(
    [...new Set(items.map((one) => one.item.entry.currency))].map((currency) => ({ currency })),
    ctx.main,
  );
  return currencies.map(({ currency }) =>
    groupOf(
      currency,
      items.filter((one) => one.item.entry.currency === currency),
      ctx,
    ),
  );
}

/** Whether any row is due today or earlier, so "Pay Subscriptions" has something to pay. */
export function hasDueSeries(groups: readonly CurrencyGroup[]): boolean {
  return groups.some((group) =>
    [...group.costs, ...group.income].some((one) => one.due && canFallDue(one.item)),
  );
}
