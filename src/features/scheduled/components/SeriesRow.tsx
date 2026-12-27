import { Button } from '@/components/ui/button';
import { type Book, RECEIVE_TEXT, type ResolveAction, SKIP_TEXT } from '@/domain';

import type { WaitingItem } from '../model/scheduled-page';
import type { SeriesItem } from '../model/subscriptions-page';
import { PAY_TEXT } from '../model/subscriptions-texts';
import { ResolvableRow } from './ResolvableRow';

/** One Series: the shared Entries row, how it repeats, its monthly cost, next date and actions. */
export function SeriesRow({
  series,
  books,
  onResolve,
}: {
  series: SeriesItem;
  books: readonly Book[];
  onResolve: (item: WaitingItem, action: ResolveAction) => void;
}) {
  const { item } = series;
  const actions: { action: ResolveAction; label: string }[] = [
    ...(series.due
      ? [
          {
            action: 'pay' as const,
            label: item.entry.direction === 'inflow' ? RECEIVE_TEXT : PAY_TEXT,
          },
        ]
      : []),
    { action: 'skip', label: SKIP_TEXT },
  ];
  return (
    <ResolvableRow
      item={item}
      books={books}
      facts={
        <>
          <span>{series.repeatText}</span>
          <span>{series.monthlyText}</span>
          <span>{series.nextDueText}</span>
        </>
      }
      actions={actions.map(({ action, label }) => (
        <Button
          key={action}
          size="sm"
          variant={action === 'pay' ? 'default' : 'outline'}
          onClick={() => {
            onResolve(item, action);
          }}
        >
          {label}
        </Button>
      ))}
    />
  );
}
