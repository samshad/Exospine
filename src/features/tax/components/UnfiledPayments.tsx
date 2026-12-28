import { Link } from 'react-router';

import { REFILE_HINT_TEXT, SEE_ALL_TAX_PAYMENTS_TEXT } from '../model/tax-payment-texts';
import { FiledLines } from './FilingRows';

export interface UnfiledPaymentsData {
  readonly lines: readonly string[];
  readonly href: string;
  readonly onOpen: () => void;
}

/** One line per currency, and under them what to do and one link to every tax payment. */
export function UnfiledPayments({ lines, href, onOpen }: UnfiledPaymentsData) {
  if (lines.length === 0) return null;
  return (
    <div className="min-w-0">
      <FiledLines lines={lines} />
      <p className="text-sm wrap-anywhere text-muted-foreground">{REFILE_HINT_TEXT}</p>
      <Link
        to={href}
        onClick={onOpen}
        className="inline-flex min-h-11 items-center text-sm font-medium underline"
      >
        {SEE_ALL_TAX_PAYMENTS_TEXT}
      </Link>
    </div>
  );
}
