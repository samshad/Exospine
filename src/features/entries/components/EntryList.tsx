import { SelectableEntryRow } from '@/components/domain';
import { DayHeader } from '@/components/domain/DayHeader';
import type { EntryListItem } from '@/domain/entries/entry-list-items';
import { loanTagLabel } from '@/components/domain/loan-tag';
import {
  type AccountId,
  type Book,
  type Category,
  categoryPathLabel,
  type Entry,
  labelFor,
  type ListRow,
} from '@/domain';
import { useVirtualRows } from '@/shared/hooks/use-virtual-rows';
import { modalState } from '@/shared/lib/modal-route';
import { entryPath } from '@/shared/lib/new-entry-address';
import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router';

import type { Selection } from '@/domain';
import { rowTag } from '../model/row-tag';

const DAY_HEIGHT = 40;
const ENTRY_HEIGHT = 64;
const LOAD_AHEAD = 20;

interface EntryListProps {
  items: readonly EntryListItem[];
  accountLabels: ReadonlyMap<AccountId, string>;
  categories: readonly Category[];
  books: readonly Book[];
  selection: Selection;
  /** The rows are still those of the search before. */
  rowsAreOld: boolean;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  fetchNextPage: () => void;
}

/** A paired Transfer row stands for its From half. */
const entryOf = (row: ListRow): Entry => (row.type === 'transfer' ? row.from : row.entry);

/** Virtualized list: only the rows near the screen exist; the next page loads near the end. */
export function EntryList({
  items,
  accountLabels,
  categories,
  books,
  selection,
  rowsAreOld,
  hasNextPage,
  isFetchingNextPage,
  fetchNextPage,
}: EntryListProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const location = useLocation();
  const navigate = useNavigate();
  const estimateSize = (index: number) =>
    items[index]?.type === 'day' ? DAY_HEIGHT : ENTRY_HEIGHT;
  const virtualizer = useVirtualRows({
    count: items.length,
    getScrollElement: () => scrollRef.current,
    estimateSize,
    // Without layout (an unmeasured or hidden row) the height is 0; keep the estimate then.
    measureElement: (element) => {
      const height = element.getBoundingClientRect().height;
      return height > 0 ? height : estimateSize(Number(element.getAttribute('data-index')));
    },
    overscan: 10,
  });
  const virtualItems = virtualizer.getVirtualItems();
  const lastIndex = virtualItems.at(-1)?.index ?? -1;

  useEffect(() => {
    if (lastIndex >= items.length - LOAD_AHEAD && hasNextPage && !isFetchingNextPage) {
      fetchNextPage();
    }
  }, [lastIndex, items.length, hasNextPage, isFetchingNextPage, fetchNextPage]);

  const open = (id: string) => {
    void navigate(entryPath(id), { state: modalState(location) });
  };

  return (
    <div
      ref={scrollRef}
      data-virtual-scroll
      // Read where the place of the list is kept (`use-page-place.ts`).
      data-rows={rowsAreOld ? 'old' : hasNextPage ? 'more' : 'all'}
      className="h-[calc(100dvh-14rem)] min-h-64 overflow-auto rounded-md border"
    >
      <div className="relative w-full" style={{ height: virtualizer.getTotalSize() }}>
        {virtualItems.map((virtualRow) => {
          const item = items[virtualRow.index];
          if (item === undefined) return null;
          return (
            <div
              key={virtualRow.key}
              data-index={virtualRow.index}
              ref={virtualizer.measureElement}
              className="absolute top-0 left-0 w-full"
              style={{ transform: `translateY(${String(virtualRow.start)}px)` }}
            >
              {item.type === 'day' ? (
                <DayHeader label={item.label} nets={item.nets} />
              ) : (
                <SelectableEntryRow
                  row={item.row}
                  selection={selection}
                  entry={entryOf(item.row)}
                  accountName={
                    item.row.type === 'transfer'
                      ? ''
                      : labelFor(item.row.entry.accountId, accountLabels)
                  }
                  {...(item.row.type === 'transfer'
                    ? {
                        pair: {
                          fromName: labelFor(item.row.from.accountId, accountLabels),
                          toName: labelFor(item.row.to.accountId, accountLabels),
                        },
                      }
                    : {})}
                  categoryName={
                    item.row.type === 'transfer'
                      ? null
                      : categoryPathLabel(
                          item.row.entry.categoryId,
                          item.row.entry.subcategoryId,
                          categories,
                        )
                  }
                  books={books}
                  tagLabel={rowTag(entryOf(item.row).status, loanTagLabel(entryOf(item.row)))}
                  onOpen={() => {
                    open(entryOf(item.row).id);
                  }}
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
