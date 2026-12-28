import {
  EntryRow,
  SelectableEntryRow,
  useFormatting,
  useLoadMoreSentinel,
} from '@/components/domain';
import { SelectionBar } from '@/components/domain/selection/SelectionBar';
import { includesTaxText } from '@/components/domain/tax/tax-texts';
import {
  type Book,
  type CurrencyCode,
  type Entry,
  formatMoneyDisplay,
  type Selection,
  type SelectionActions,
} from '@/domain';
import { includesInterestText } from '@/domain/loans/loan-interest-text';
import { modalState } from '@/shared/lib/modal-route';
import { entryPath } from '@/shared/lib/new-entry-address';
import type { ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router';

import type { LinkedEntryRow } from '../model/linked-rows';
import { entriesCountText } from '../model/goal-text';

/** The Selection of the rows and what its bar writes; leave it out for plain, unselectable rows. */
export interface LinkedSelection {
  readonly state: Selection;
  readonly actions: SelectionActions;
  readonly saving: boolean;
  readonly tools: 'entries' | 'goal';
}

export interface LinkedEntriesData {
  readonly rows: readonly LinkedEntryRow[];
  readonly count: number | null;
  readonly loading: boolean;
  readonly books: readonly Book[];
  readonly hasMore: boolean;
  readonly onMore: () => void;
  readonly selection?: LinkedSelection;
}

/** A small line under a row that names a part of its amount, in the row's currency. */
function IncludedLine({
  amount,
  currency,
  words,
}: {
  amount: number;
  currency: CurrencyCode;
  words: (amount: string) => string;
}) {
  const { settings, findCurrency } = useFormatting();
  return (
    <span className="block text-xs wrap-anywhere text-muted-foreground">
      {words(formatMoneyDisplay(amount, findCurrency(currency), { settings }))}
    </span>
  );
}

/** The `detail` of a row: the tax of a Loan's start row, or the interest inside a payment. */
function includedDetail({ kind, currency, taxAmount, loanInterestAmount }: Entry) {
  // Only the start row of a Loan can carry a tax, and only a payment can have interest.
  const tax = kind === 'loan-principal' ? (taxAmount ?? 0) : 0;
  const amount = tax > 0 ? tax : (loanInterestAmount ?? 0);
  if (amount <= 0) return {};
  const words = tax > 0 ? includesTaxText : includesInterestText;
  return { detail: <IncludedLine amount={amount} currency={currency} words={words} /> };
}

/** The linked Entries: count line, the Selection bar while rows are selected, then the rows. */
export function LinkedEntries({
  data,
  empty,
}: {
  data: LinkedEntriesData;
  /** Shown in place of the rows while there are none. */
  empty?: ReactNode;
}) {
  const { selection } = data;
  const location = useLocation();
  const navigate = useNavigate();
  const { hasMore, onMore, rows } = data;
  const end = useLoadMoreSentinel(hasMore, rows, onMore);
  const open = (entry: Entry) => {
    void navigate(entryPath(entry.id), { state: modalState(location) });
  };
  const isEmpty = !data.loading && data.rows.length === 0;
  return (
    <section aria-labelledby="linked-entries" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="linked-entries" className="text-xl font-semibold">
          Entries
        </h2>
        {data.count !== null && (
          <p className="text-sm text-muted-foreground">{entriesCountText(data.count)}</p>
        )}
      </div>
      {selection?.state.active === true && (
        <SelectionBar
          state={selection.state.bar}
          tools={selection.tools}
          saving={selection.saving}
          actions={selection.actions}
          onSelectAll={selection.state.selectAll}
          onClear={selection.state.clear}
        />
      )}
      {isEmpty && empty}
      {data.rows.length > 0 && (
        <ul className="divide-y overflow-hidden rounded-lg border">
          {data.rows.map((item) => (
            <li key={item.entry.id}>
              {selection === undefined ? (
                <EntryRow
                  {...includedDetail(item.entry)}
                  entry={item.entry}
                  accountName={item.accountName}
                  categoryName={item.categoryName}
                  books={data.books}
                  onOpen={() => {
                    open(item.entry);
                  }}
                />
              ) : (
                <SelectableEntryRow
                  {...includedDetail(item.entry)}
                  row={item.row}
                  selection={selection.state}
                  entry={item.entry}
                  accountName={item.accountName}
                  categoryName={item.categoryName}
                  books={data.books}
                  onOpen={() => {
                    open(item.entry);
                  }}
                />
              )}
            </li>
          ))}
        </ul>
      )}
      {hasMore && <div ref={end} aria-hidden="true" className="h-1" />}
    </section>
  );
}
