import { LoadError } from '@/components/domain';
import { taxReportPath } from '@/components/domain/tax/tax-report-path';
import type { LookupRead } from '@/shared/lib/load-status';
import { Fragment } from 'react';
import { Link } from 'react-router';

import { TAX_CHIP_LOAD_FAILED_TEXT, type TaxChipContent } from '../model/tax-chip';

/**
 * The Tax Chip: one link into the Tax Report, all its words its name. Nothing while it loads or
 * when there is nothing to say. Only the Book name is cut; the other parts wrap.
 */
export function TaxChipView({ state }: { state: LookupRead<TaxChipContent | null> }) {
  if (state.status === 'error') {
    return (
      <div className="not-first:mt-2">
        <LoadError message={TAX_CHIP_LOAD_FAILED_TEXT} onRetry={state.retry} />
      </div>
    );
  }
  if (state.status === 'loading' || state.data === null) return null;
  const { bookName, parts, period, pick, today } = state.data;
  return (
    <Link
      to={taxReportPath(period, pick, today)}
      className="flex min-h-11 flex-wrap items-center gap-x-1 rounded-lg border px-3 py-2 text-sm font-medium outline-none not-first:mt-2 hover:bg-muted/40 focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      {bookName !== null && (
        <>
          <span className="flex max-w-full min-w-0 gap-x-1">
            <span className="min-w-0 truncate">{bookName}</span> <span className="shrink-0">·</span>
          </span>{' '}
        </>
      )}
      {/* The spaces stand between the parts: inside one, a screen reader's name would lose them. */}
      {parts.map((part, index) => (
        <Fragment key={part}>
          {index > 0 && ' '}
          <span className="min-w-0 [overflow-wrap:anywhere]">
            {index < parts.length - 1 ? `${part} ·` : part}
          </span>
        </Fragment>
      ))}
    </Link>
  );
}
