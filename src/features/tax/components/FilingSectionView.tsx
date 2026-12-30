import { Button } from '@/components/ui/button';
import type { TaxFiling } from '@/domain';
import { type RefObject, useId } from 'react';

import type { FilingSectionState } from '../model/filing-section';
import {
  AFTER_SENDING_TEXT,
  alreadyFiledText,
  CHOOSE_BOOK_TEXT,
  CLEAR_FILTERS_TEXT,
  COVERED_TEXT,
  filedOnText,
  filingMark,
  markFiledText,
  NOT_BEGUN_TEXT,
  readyToFileText,
  RECORDED_TEXT,
} from '../model/filing-texts';
import { FilingPayments, type PaymentActions } from './FilingPayments';
import {
  FiledLines,
  type FilingActions,
  FilingButtons,
  FilingRows,
  OwnFilings,
} from './FilingRows';
import { UnfiledPayments, type UnfiledPaymentsData } from './UnfiledPayments';

type Dates = Pick<TaxFiling, 'periodStart' | 'periodEnd'>;

function headingOf({ state, own }: FilingSectionState, dates: Dates): string {
  const [first, second] = own;
  // Several have a date each, so the heading names none of them.
  if (second !== undefined) return alreadyFiledText(dates);
  if (first !== undefined) return filedOnText(first.filedOn);
  return state === 'covered' ? alreadyFiledText(dates) : readyToFileText(dates);
}

const NOTES = {
  own: RECORDED_TEXT,
  'not-begun': NOT_BEGUN_TEXT,
  covered: COVERED_TEXT,
  ready: AFTER_SENDING_TEXT,
} as const;

interface FilingSectionViewProps {
  section: FilingSectionState;
  dates: Dates;
  /** The press guard of the buttons starts again when this changes. */
  buttonsKey: string;
  headingRef: RefObject<HTMLHeadingElement | null>;
  onMark: () => void;
  /** What an own filing was filed with, and what differs today. */
  ownLinesOf: (filing: TaxFiling) => readonly string[];
  /** The same of another filing, which is not compared. */
  linesOf: (filing: TaxFiling) => readonly string[];
  payments: PaymentActions;
  unfiled: UnfiledPaymentsData;
}

/** Whether the period is filed, the way to record that it is, and the filings on record. */
export function FilingSectionView({
  section,
  dates,
  buttonsKey,
  headingRef,
  onMark,
  ownLinesOf,
  linesOf,
  payments,
  unfiled,
  ...actions
}: FilingSectionViewProps & Omit<FilingActions, 'markOf'>) {
  const headingId = useId();
  const { state, own, others, button } = section;
  const markOf = (filing: TaxFiling) => filingMark(filing, section, actions.books);
  const paymentsOf = (filing: TaxFiling) => (
    <FilingPayments
      filing={filing}
      books={actions.books}
      mark={markOf(filing)}
      payments={payments}
    />
  );
  // One filing stands in the section itself; several are listed, each with its own.
  const only = own.length === 1 ? own[0] : undefined;
  const rowActions = { ...actions, markOf };

  return (
    <section aria-labelledby={headingId} className="min-w-0 space-y-2">
      <h3 id={headingId} ref={headingRef} tabIndex={-1} className="font-semibold wrap-anywhere">
        {headingOf(section, dates)}
      </h3>
      <p className="text-sm text-muted-foreground">{NOTES[state]}</p>
      {only !== undefined && <FiledLines lines={ownLinesOf(only)} />}
      {typeof only?.note === 'string' && (
        <p className="min-w-0 text-sm wrap-anywhere whitespace-pre-wrap">{only.note}</p>
      )}
      {button === 'home' && <p className="text-sm">{CHOOSE_BOOK_TEXT}</p>}
      {button === 'filters' && <p className="text-sm">{CLEAR_FILTERS_TEXT}</p>}
      {(own.length > 0 || button === 'mark' || others.length > 0) && (
        <div key={buttonsKey} className="flex min-w-0 press-guard flex-col items-start gap-2">
          {only !== undefined && paymentsOf(only)}
          {only !== undefined && <FilingButtons filing={only} {...rowActions} />}
          {own.length > 1 && (
            <OwnFilings
              labelledBy={headingId}
              filings={own}
              linesOf={ownLinesOf}
              paymentsOf={paymentsOf}
              {...rowActions}
            />
          )}
          {button === 'mark' && (
            <Button type="button" className="h-auto max-w-full whitespace-normal" onClick={onMark}>
              {markFiledText(dates)}
            </Button>
          )}
          {others.length > 0 && (
            <FilingRows
              filings={others}
              linesOf={linesOf}
              paymentsOf={paymentsOf}
              {...rowActions}
            />
          )}
        </div>
      )}
      <UnfiledPayments {...unfiled} />
    </section>
  );
}
