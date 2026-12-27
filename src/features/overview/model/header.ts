import {
  type Book,
  type BookScope,
  type CivilDate,
  formatLongDate,
  hasActiveBusinessBook,
  scopeLabel,
} from '@/domain';

/** Which cards sit under Balances: none while loading, the welcome card on an empty Ledger, else the activity cards. */
export type OverviewCards = 'loading' | 'welcome' | 'activity';

/** "SUNDAY, DECEMBER 13, 2026 · Atlantic Time": the long date, uppercase, then the device's plain zone name. */
export function headerDateText(today: CivilDate, zoneName: string | null): string {
  const date = formatLongDate(today).toUpperCase();
  return zoneName === null ? date : `${date} · ${zoneName}`;
}

/** "Scope: [label]", only while the Book switch is shown. */
export function scopeLine(scope: BookScope, books: readonly Book[]): string | null {
  return hasActiveBusinessBook(books) ? `Scope: ${scopeLabel(scope, books)}` : null;
}

/** Decides the cards from "does the Ledger hold any Entry" (undefined while it loads). */
export function overviewCards(hasAny: boolean | undefined): OverviewCards {
  if (hasAny === undefined) return 'loading';
  return hasAny ? 'activity' : 'welcome';
}
