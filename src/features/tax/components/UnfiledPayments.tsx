import { Link } from 'react-router';

import { SEE_ALL_TAX_PAYMENTS_TEXT } from '../model/tax-payment-texts';
import { FiledLines } from './FilingRows';

export interface UnfiledPaymentsData {
  readonly lines: readonly string[];
  readonly href: string;
  readonly onOpen: () => void;
}

/** One line per currency, and under them one link to every tax payment. */
export function UnfiledPayments({ lines, href, onOpen }: UnfiledPaymentsData) {
  if (lines.length === 0) return null;
  return (
    <div className="min-w-0">
      <FiledLines lines={lines} />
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
