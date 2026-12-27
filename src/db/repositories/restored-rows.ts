import type { Entry, Loan, RecentlyDeletedItem } from '@/domain';

/** What items put back, for the filed-return question; Transfer halves never. */
export interface RestoredRows {
  /** The Entries, those that come back with a Loan included. */
  readonly entries: Entry[];
  /** The Loans that come back with them. */
  readonly loans: Loan[];
}

export const NO_ROWS: RestoredRows = { entries: [], loans: [] };

export function restoredRows(items: readonly RecentlyDeletedItem[]): RestoredRows {
  return {
    entries: items.flatMap(({ payload }) => {
      if (payload.type === 'entry') return [payload.entry];
      return payload.type === 'loan' ? payload.entries : [];
    }),
    loans: items.flatMap(({ payload }) => (payload.type === 'loan' ? [payload.loan] : [])),
  };
}
