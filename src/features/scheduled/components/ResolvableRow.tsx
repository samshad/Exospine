import { EntryRow } from '@/components/domain';
import { loanTagLabel } from '@/components/domain/loan-tag';
import { Badge } from '@/components/ui/badge';
import type { Book } from '@/domain';
import { modalState } from '@/shared/lib/modal-route';
import { entryPath } from '@/shared/lib/new-entry-address';
import type { ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router';

import type { WaitingItem } from '../model/scheduled-page';

/**
 * The frame both lists share: the Entries row, then a line of facts, the block marker and the
 * actions (none on a read-only row).
 */
export function ResolvableRow({
  item,
  books,
  facts,
  actions,
}: {
  item: WaitingItem;
  books: readonly Book[];
  facts: ReactNode;
  actions: ReactNode;
}) {
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <div>
      <EntryRow
        entry={item.entry}
        accountName={item.accountName}
        categoryName={item.categoryName}
        books={books}
        tagLabel={loanTagLabel(item.entry)}
        {...(item.pair === null ? {} : { pair: item.pair })}
        onOpen={() => {
          void navigate(entryPath(item.entry.id), { state: modalState(location) });
        }}
      />
      <div className="flex flex-wrap items-center gap-2 px-3 pb-3 text-sm text-muted-foreground">
        {facts}
        {item.marker === null ? null : <Badge variant="outline">{item.marker}</Badge>}
        {item.readOnly ? null : <span className="ml-auto flex gap-2">{actions}</span>}
      </div>
    </div>
  );
}
