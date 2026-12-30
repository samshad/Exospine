import { Button } from '@/components/ui/button';
import type { Book, Direction, TaxFiling } from '@/domain';

import { filingActionName } from '../model/filing-texts';
import { recordText } from '../model/tax-payment-texts';
import { FiledLines } from './FilingRows';

export interface PaymentActions {
  /** What is paid for a filing, and which buttons it has. */
  readonly of: (filing: TaxFiling) => {
    readonly lines: readonly string[];
    readonly record: readonly Direction[];
  };
  readonly onRecord: (filing: TaxFiling, direction: Direction) => void;
}

export function FilingPayments({
  filing,
  books,
  mark,
  payments,
}: {
  filing: TaxFiling;
  books: readonly Book[];
  /** `filingMark` of this filing. */
  mark: string | null;
  payments: PaymentActions;
}) {
  const { lines, record } = payments.of(filing);
  return (
    <>
      <FiledLines lines={lines} />
      {record.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {record.map((direction) => (
            <Button
              key={direction}
              type="button"
              variant="outline"
              size="sm"
              className={mark === null ? undefined : 'min-h-11'}
              aria-label={filingActionName(recordText(direction), filing, books, mark)}
              onClick={() => {
                payments.onRecord(filing, direction);
              }}
            >
              {recordText(direction)}
            </Button>
          ))}
        </div>
      )}
    </>
  );
}
