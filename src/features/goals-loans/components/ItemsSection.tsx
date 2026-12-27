import { LoadError, PlanSectionEmpty, PlanSectionHeader } from '@/components/domain';
import type { LoadState } from '@/shared/lib/load-status';
import type { ReactNode } from 'react';
import { NewItemLink } from './NewItemLink';

/** The words and links of one kind of item in its Plan section. */
export interface ItemsSectionTexts {
  readonly title: string;
  /** A line under the title (optional). */
  readonly subtitle?: string;
  readonly editTo: string;
  readonly editText: string;
  readonly loadFailed: string;
  readonly empty: string;
  readonly newText: string;
  readonly newTo: string;
}

/** A Plan section of items: the open ones as cards, or the empty state; it ignores the Book scope. */
export function ItemsSection<T>({
  page,
  items,
  texts,
  renderItem,
  emptyHidden = false,
}: {
  page: LoadState;
  /** The open items in Plan order; null until they load. */
  items: readonly T[] | null;
  texts: ItemsSectionTexts;
  renderItem: (item: T) => ReactNode;
  /** Leave out the empty text (items exist but none is shown here). */
  emptyHidden?: boolean;
}) {
  return (
    <div className="flex flex-col gap-4">
      <PlanSectionHeader
        title={texts.title}
        editTo={items === null ? undefined : texts.editTo}
        editText={texts.editText}
      />
      {texts.subtitle !== undefined && (
        <p className="text-sm text-muted-foreground">{texts.subtitle}</p>
      )}
      {page.status === 'error' && <LoadError message={texts.loadFailed} onRetry={page.retry} />}
      {items?.length === 0 && !emptyHidden && (
        <PlanSectionEmpty message={texts.empty}>
          <NewItemLink to={texts.newTo} text={texts.newText} />
        </PlanSectionEmpty>
      )}
      {items !== null && items.length > 0 && (
        <ul className="flex flex-col gap-2">{items.map((item) => renderItem(item))}</ul>
      )}
    </div>
  );
}
