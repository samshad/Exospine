import { Button } from '@/components/ui/button';
import { RECEIVE_TEXT, SKIP_TEXT } from '@/domain';

import {
  MARK_PAID_TEXT,
  type ResolutionSlice,
  WAITING_PAY_TEXT,
  WAITING_RECEIVE_TEXT,
} from '../../model/sections/resolution';
import type { SectionViewProps } from './section-view';

/**
 * "Waiting to be paid" with Mark paid and Skip, or "Waiting to be received" with Receive and Skip.
 * A loan row (an Installment) is only paid, through the loan rule: no Skip (owner decision 4).
 */
export function ResolutionBar({ slice, view, ctx, resolve }: SectionViewProps<ResolutionSlice>) {
  // A Closed Account's entry and a locked Transfer are read-only history (02 §4.3.5, 03 §2.3.2).
  if (!slice.waiting || resolve === null || view.mode === 'closed' || view.lock !== 'none') {
    return null;
  }
  const loanRow = (ctx.loanKind ?? null) !== null;
  const inflow = slice.direction === 'inflow';
  return (
    <div id="entry-resolution" tabIndex={-1} className="space-y-2 outline-none">
      <p className="text-sm font-medium">{inflow ? WAITING_RECEIVE_TEXT : WAITING_PAY_TEXT}</p>
      <div className="flex gap-2">
        <Button
          type="button"
          onClick={() => {
            resolve('pay');
          }}
        >
          {inflow ? RECEIVE_TEXT : MARK_PAID_TEXT}
        </Button>
        {loanRow ? null : (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              resolve('skip');
            }}
          >
            {SKIP_TEXT}
          </Button>
        )}
      </div>
    </div>
  );
}
