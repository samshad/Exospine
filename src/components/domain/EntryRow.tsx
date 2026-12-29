import {
  entryDescription,
  signedAmount,
  formatMoneyDisplay,
  TRANSFER_TEXT,
  type Book,
  type Entry,
} from '@/domain';
import { cn } from 'cn';
import { ArrowLeftRightIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { Badge } from '../ui/badge';
import { BookPill } from './BookPill';
import { useFormatting } from './formatting-context';
import { MoneyAmount } from './MoneyAmount';

interface EntryRowProps {
  entry: Entry;
  accountName?: string | null;
  categoryName: string | null;
  books: readonly Book[];
  onOpen: () => void;
  /** Shows the selection checkbox. */
  selectable?: boolean;
  selected?: boolean;
  /** Called with whether Shift was held, so the caller can select a range. */
  onToggle?: (shift: boolean) => void;
  /** A paired Transfer: one row, "From → To", unsigned and uncoloured. */
  pair?: { fromName: string; toName: string };
  /** Optional kind badge such as "Transfer" or "Balance correction". */
  tagLabel?: string | null;
  /** More lines under the row, inside the open button: pressed and read with the Entry. */
  detail?: ReactNode;
}

/** One line of the Entries list: an optional checkbox and the open button, side by side. */
export function EntryRow({
  entry,
  accountName = null,
  categoryName,
  books,
  onOpen,
  selectable = false,
  selected = false,
  onToggle,
  pair,
  tagLabel = null,
  detail,
}: EntryRowProps) {
  const mainText =
    pair !== undefined
      ? `${pair.fromName} → ${pair.toName}`
      : entryDescription(entry, categoryName);
  // A Transfer's second line is the title the person typed, if any (D22).
  const secondLine =
    pair !== undefined
      ? entry.title
      : [accountName, categoryName]
          .filter((part): part is string => part !== null && part !== '')
          .join(' · ');
  const { settings, findCurrency } = useFormatting();
  const signed = signedAmount(entry, entry.direction).amount;
  const equivalent =
    entry.equivalentAmount !== null && entry.equivalentCurrency !== null
      ? formatMoneyDisplay(entry.equivalentAmount, findCurrency(entry.equivalentCurrency), {
          settings,
        })
      : null;
  return (
    <div className="group flex w-full items-center hover:bg-accent">
      {selectable ? (
        <input
          type="checkbox"
          aria-label={`Select ${mainText}`}
          checked={selected}
          onChange={() => undefined}
          onClick={(event) => {
            onToggle?.(event.shiftKey);
          }}
          className={cn(
            'ml-3 size-4 shrink-0 accent-primary focus-visible:opacity-100 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none',
            selected
              ? 'opacity-100'
              : 'opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100',
          )}
        />
      ) : null}
      <button
        type="button"
        onClick={onOpen}
        className="flex min-w-0 flex-1 items-start px-3 py-3 text-left focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none sm:items-center"
      >
        {pair !== undefined ? (
          <ArrowLeftRightIcon
            role="img"
            aria-label={TRANSFER_TEXT}
            className="mt-1 mr-2 size-4 shrink-0 text-muted-foreground sm:mt-0"
          />
        ) : null}
        {/* The document keeps the reading order. Below sm only `order` moves the amount up beside the
            title; without 8rem left for the title it takes a line of its own. From sm it is one grid.
            Explicit start/end lines only: a span shorthand resets the start and breaks the placement.
            `self-end` and `self-start` keep title and second line together beside a tall Book pill.
            The title column gives way down to 6rem, so a long tag and amount do not break a Book
            name mid-word. */}
        <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 sm:grid sm:grid-cols-[minmax(6rem,1fr)_max-content_fit-content(35%)_fit-content(40%)] sm:gap-x-2">
          {pair !== undefined ? (
            // Names that do not fit on one line take two, so "from where to where" stays readable (D22).
            <span className="flex min-w-0 flex-[1_1_8rem] flex-wrap font-medium sm:col-start-1 sm:row-start-1 sm:self-end">
              <span className="max-w-full truncate whitespace-pre">{`${pair.fromName} `}</span>
              <span className="max-w-full truncate">{`→ ${pair.toName}`}</span>
            </span>
          ) : (
            <span className="min-w-0 flex-[1_1_8rem] truncate font-medium sm:col-start-1 sm:row-start-1 sm:self-end">
              {mainText}
            </span>
          )}
          {tagLabel ? (
            <Badge
              variant="outline"
              className="order-3 max-w-full sm:col-start-2 sm:row-start-1 sm:row-end-3"
            >
              {tagLabel}
            </Badge>
          ) : null}
          <span className="order-3 min-w-0 flex-[1_1_auto] truncate text-sm text-muted-foreground sm:col-start-1 sm:row-start-2 sm:self-start">
            {secondLine}
          </span>
          {/* Empty until a Business Book is active; then it must not leave a gap. */}
          <span className="order-3 flex max-w-full min-w-0 empty:hidden sm:col-start-3 sm:row-start-1 sm:row-end-3">
            <BookPill bookId={entry.bookId} books={books} />
          </span>
          <span aria-hidden="true" className="order-2 basis-full sm:hidden" />
          <span className="order-1 ml-auto flex max-w-full shrink-0 flex-col items-end text-right sm:col-start-4 sm:row-start-1 sm:row-end-3">
            {pair !== undefined ? (
              <span className="text-foreground">
                {formatMoneyDisplay(entry.amount, findCurrency(entry.currency), { settings })}
              </span>
            ) : (
              <MoneyAmount value={signed} currency={entry.currency} plusSign />
            )}
            {equivalent !== null ? (
              <span className="text-xs text-muted-foreground">{equivalent}</span>
            ) : null}
          </span>
          {detail !== undefined ? (
            <span className="order-4 min-w-0 basis-full sm:col-start-1 sm:col-end-5 sm:row-start-3">
              {detail}
            </span>
          ) : null}
        </span>
      </button>
    </div>
  );
}
