import { Button } from '@/components/ui/button';
import { type Book, filingPeriodName, type TaxFiling } from '@/domain';
import { type ReactNode, useId } from 'react';

import {
  coversText,
  EDIT_FILING_TEXT,
  filedOnText,
  filingActionName,
  OTHER_FILINGS_TEXT,
  UNMARK_TEXT,
} from '../model/filing-texts';

export interface FilingActions {
  readonly books: readonly Book[];
  /** What tells a filing from its twins; null when it has none. */
  readonly markOf: (filing: TaxFiling) => string | null;
  /** An unmark is running: every "Unmark" waits for it. */
  readonly busy: boolean;
  readonly onEdit: (filing: TaxFiling) => void;
  /** `button` is the pressed one, for the focus after a failure. */
  readonly onUnmark: (filing: TaxFiling, button: HTMLButtonElement) => void;
}

export function FiledLines({ lines }: { lines: readonly string[] }) {
  return lines.map((line) => (
    <p key={line} className="min-w-0 text-sm wrap-anywhere">
      {line}
    </p>
  ));
}

export function FilingButtons({
  filing,
  books,
  markOf,
  busy,
  onEdit,
  onUnmark,
}: FilingActions & { filing: TaxFiling }) {
  const mark = markOf(filing);
  // Twins put equal buttons under each other: each gets a full target. One filing keeps its size.
  const height = mark === null ? undefined : 'min-h-11';
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        className={height}
        aria-label={filingActionName(EDIT_FILING_TEXT, filing, books, mark)}
        onClick={() => {
          onEdit(filing);
        }}
      >
        {EDIT_FILING_TEXT}
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className={height}
        aria-label={filingActionName(UNMARK_TEXT, filing, books, mark)}
        disabled={busy}
        onClick={(event) => {
          onUnmark(filing, event.currentTarget);
        }}
      >
        {UNMARK_TEXT}
      </Button>
    </div>
  );
}

/** The filings of exactly the period when there are several: each with all that is its own. */
export function OwnFilings({
  labelledBy,
  filings,
  linesOf,
  paymentsOf,
  ...actions
}: FilingActions & {
  labelledBy: string;
  filings: readonly TaxFiling[];
  linesOf: (filing: TaxFiling) => readonly string[];
  paymentsOf: (filing: TaxFiling) => ReactNode;
}) {
  return (
    <ul aria-labelledby={labelledBy} className="w-full min-w-0 space-y-4">
      {filings.map((filing) => (
        <li key={filing.id} className="min-w-0 space-y-2 text-sm wrap-anywhere">
          <p className="font-medium">{actions.markOf(filing)}</p>
          <FiledLines lines={linesOf(filing)} />
          {filing.note !== null && <p className="whitespace-pre-wrap">{filing.note}</p>}
          {paymentsOf(filing)}
          <FilingButtons filing={filing} {...actions} />
        </li>
      ))}
    </ul>
  );
}

/** The other filings that share a day with the period. */
export function FilingRows({
  filings,
  linesOf,
  paymentsOf,
  ...actions
}: FilingActions & {
  filings: readonly TaxFiling[];
  linesOf: (filing: TaxFiling) => readonly string[];
  /** What is paid for a filing, and the buttons that record more. */
  paymentsOf: (filing: TaxFiling) => ReactNode;
}) {
  const headingId = useId();

  return (
    <div className="w-full min-w-0 space-y-2">
      <h4 id={headingId} className="text-sm font-semibold">
        {OTHER_FILINGS_TEXT}
      </h4>
      <ul aria-labelledby={headingId} className="space-y-3">
        {filings.map((filing) => {
          const covers = coversText(filing.bookId, actions.books);
          return (
            <li key={filing.id} className="min-w-0 space-y-1 text-sm wrap-anywhere">
              <p className="font-medium">{filingPeriodName(filing)}</p>
              {covers !== null && <p>{covers}</p>}
              <p>{actions.markOf(filing) ?? filedOnText(filing.filedOn)}</p>
              <FiledLines lines={linesOf(filing)} />
              {paymentsOf(filing)}
              {filing.note !== null && <p className="whitespace-pre-wrap">{filing.note}</p>}
              <FilingButtons filing={filing} {...actions} />
            </li>
          );
        })}
      </ul>
    </div>
  );
}
