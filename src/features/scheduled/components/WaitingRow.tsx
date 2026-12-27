import { Button } from '@/components/ui/button';
import { type Book, isInstallment, RECEIVE_TEXT, type ResolveAction, SKIP_TEXT } from '@/domain';

import { PAY_NOW_TEXT } from '../model/batch-texts';
import type { WaitingItem } from '../model/scheduled-page';
import { SKIP_TOOLTIP_TEXT } from '../model/scheduled-texts';
import { ResolvableRow } from './ResolvableRow';

/**
 * One waiting Entry or Transfer: the shared Entries row, its due date and any block marker. A
 * loan row (an Installment) is only paid: no Skip (owner decision 4).
 */
export function WaitingRow({
  item,
  books,
  onResolve,
}: {
  item: WaitingItem;
  books: readonly Book[];
  onResolve: (item: WaitingItem, action: ResolveAction) => void;
}) {
  return (
    <ResolvableRow
      item={item}
      books={books}
      facts={<span>{item.dueText}</span>}
      actions={
        <>
          <Button
            size="sm"
            onClick={() => {
              onResolve(item, 'pay');
            }}
          >
            {item.entry.direction === 'inflow' ? RECEIVE_TEXT : PAY_NOW_TEXT}
          </Button>
          {isInstallment(item.entry) ? null : (
            <Button
              size="sm"
              variant="outline"
              title={SKIP_TOOLTIP_TEXT}
              onClick={() => {
                onResolve(item, 'skip');
              }}
            >
              {SKIP_TEXT}
            </Button>
          )}
        </>
      }
    />
  );
}
