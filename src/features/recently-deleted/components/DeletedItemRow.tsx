import { OwnPressButton } from '@/components/domain/SteadyButton';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

import type { DeletedRow } from '../model/deleted-groups';
import { ItemSummary } from './ItemSummary';

interface DeletedItemRowProps {
  row: DeletedRow;
  busy: boolean;
  onRestore: () => void;
  onDeleteForever: () => void;
  onOpenContents: () => void;
}

/** One deleted item: kind badge, title, summary and its two actions; a Transfer or a Category with contents opens them on tap. */
export function DeletedItemRow({
  row,
  busy,
  onRestore,
  onDeleteForever,
  onOpenContents,
}: DeletedItemRowProps) {
  const text = (
    <>
      <span className="truncate font-medium">{row.title}</span>
      <span className="truncate text-sm text-muted-foreground">
        <ItemSummary row={row} />
      </span>
    </>
  );
  return (
    <li
      aria-label={row.title}
      className="flex flex-wrap items-center justify-between gap-3 px-3 py-3"
    >
      <div className="flex min-w-0 flex-1 basis-48 items-center gap-3">
        <Badge variant="outline">{row.badge}</Badge>
        {row.itemType === 'transfer' || row.contents.length > 0 ? (
          <button
            type="button"
            onClick={onOpenContents}
            className="flex min-w-0 flex-col text-left focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            {text}
          </button>
        ) : (
          <span className="flex min-w-0 flex-col">{text}</span>
        )}
      </div>
      <div className="flex gap-2">
        <OwnPressButton variant="outline" size="sm" disabled={busy} onClick={onRestore}>
          Restore
        </OwnPressButton>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="text-destructive hover:text-destructive"
          disabled={busy}
          onClick={onDeleteForever}
        >
          Delete forever
        </Button>
      </div>
    </li>
  );
}
