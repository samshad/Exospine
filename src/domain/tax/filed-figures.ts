import { HOME_BOOK_ID } from '../books/book';
import { type CurrencyCode, parseCurrencyCode } from '../money/currency-code';
import type { MinorUnits } from '../money/money';
import { addTotalAmounts, isTooLarge, type TotalAmount } from '../money/total-amount';
import { netTaxOf } from '../reports/report-totals';
import type { TaxPeriodBlock } from './tax-period-totals';

/**
 * What one currency's return held when it was filed, in Minor Units: the tax collected and paid,
 * and the income and expenses before tax. The net is not kept: `filedNetTax` works it out.
 * The stored shape is final once released (ADR 0009).
 */
export interface FiledFigure {
  readonly currency: CurrencyCode;
  readonly collected: MinorUnits;
  readonly paid: MinorUnits;
  readonly income: MinorUnits;
  readonly expenses: MinorUnits;
}

/** One per currency. Empty for a return filed with nothing in it; null stands for "not known". */
export type FiledFigures = readonly FiledFigure[];

export const filedNetTax = ({ collected, paid }: FiledFigure): TotalAmount =>
  netTaxOf(BigInt(collected), BigInt(paid));

function figureOf(currency: CurrencyCode, amounts: readonly TotalAmount[]): FiledFigure | null {
  const [collected, paid, income, expenses] = amounts.map((amount) =>
    isTooLarge(amount) ? null : (amount as MinorUnits),
  );
  if (collected == null || paid == null || income == null || expenses == null) return null;
  return { currency, collected, paid, income, expenses };
}

/**
 * The figures to keep, from the blocks of `taxPeriodTotals`: the Business side only, so a currency
 * held only by Home is left out. Null when any of them is too large to be exact.
 */
export function filedFiguresOf(blocks: readonly TaxPeriodBlock[]): FiledFigures | null {
  const kept: FiledFigure[] = [];
  for (const { currency, figures, books } of blocks) {
    if (!books.some((row) => row.bookId !== HOME_BOOK_ID && row.count > 0)) continue;
    const figure = figureOf(currency, [
      figures.taxCollected,
      figures.taxPaid,
      addTotalAmounts(figures.taxedIncome, figures.nonTaxedIncome),
      figures.expensesPreTax,
    ]);
    if (figure === null) return null;
    kept.push(figure);
  }
  return kept;
}

const amountOf = (value: unknown): MinorUnits | null =>
  typeof value === 'number' && Number.isSafeInteger(value) ? (value as MinorUnits) : null;

function readFigure(raw: unknown): FiledFigure | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const item = raw as Record<string, unknown>;
  const currency = typeof item.currency === 'string' ? parseCurrencyCode(item.currency) : null;
  const collected = amountOf(item.collected);
  const paid = amountOf(item.paid);
  const income = amountOf(item.income);
  const expenses = amountOf(item.expenses);
  if (!currency?.ok || collected === null || paid === null) return null;
  if (income === null || expenses === null) return null;
  return { currency: currency.value, collected, paid, income, expenses };
}

/**
 * Kept figures read from JSON. Null when the list is missing or any part of it cannot be trusted:
 * a half-read list would show wrong figures as filed ones.
 */
export function parseFiledFigures(raw: unknown): FiledFigures | null {
  if (!Array.isArray(raw)) return null;
  const figures = raw.map(readFigure);
  if (!figures.every((figure) => figure !== null)) return null;
  const currencies = new Set(figures.map((figure) => figure.currency));
  return currencies.size === figures.length ? figures : null;
}

/** The `filed_figures` column as read. */
export function parseFiledFiguresText(text: unknown): FiledFigures | null {
  if (typeof text !== 'string') return null;
  try {
    return parseFiledFigures(JSON.parse(text));
  } catch {
    return null;
  }
}

/** The `filed_figures` column as written. */
export function filedFiguresText(figures: FiledFigures | null): string | null {
  if (figures === null) return null;
  const items = figures.map(({ currency, collected, paid, income, expenses }) => ({
    currency,
    collected,
    paid,
    income,
    expenses,
  }));
  return JSON.stringify(items);
}
