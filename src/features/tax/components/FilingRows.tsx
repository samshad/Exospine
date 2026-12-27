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
  busy,
  onEdit,
  onUnmark,
}: FilingActions & { filing: TaxFiling }) {
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-label={filingActionName(EDIT_FILING_TEXT, filing, books)}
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
        aria-label={filingActionName(UNMARK_TEXT, filing, books)}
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
              <p>{filedOnText(filing.filedOn)}</p>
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
