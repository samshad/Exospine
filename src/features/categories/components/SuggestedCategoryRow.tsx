import { CheckRow } from '@/components/domain/CheckRow';
import { ShowSubcategoriesButton } from '@/components/domain/SearchableList';
import type { SuggestedCategory } from '@/domain/categories/ready-made/suggestions';
import { useRef, useState } from 'react';

import { offeredSubs, type SuggestedData } from '../model/suggested-form';
import {
  ARCHIVED_REASON,
  inYourCategoryText,
  nameTakenReason,
  subcategoriesOfText,
} from '../model/suggested-texts';

/** One ready-made Category: its check box or its reason, and its Subcategories once opened. */
export function SuggestedCategoryRow({
  item,
  page,
}: {
  item: SuggestedCategory;
  page: SuggestedData;
}) {
  const [open, setOpen] = useState(false);
  const group = useRef<HTMLDivElement>(null);
  if (item.status === 'archived' || item.status === 'name-taken') {
    return (
      <div className="flex min-h-11 flex-col justify-center text-sm wrap-anywhere">
        <p>{item.category.name}</p>
        <p className="text-muted-foreground">
          {item.status === 'archived' ? ARCHIVED_REASON : nameTakenReason(item.otherKind)}
        </p>
      </div>
    );
  }

  const name = item.status === 'partly' ? item.existing.name : item.category.name;
  const subs = offeredSubs(item);
  return (
    <div className="flex flex-col gap-1">
      {item.status === 'partly' ? (
        <h3 className="text-sm font-medium wrap-anywhere">{inYourCategoryText(name)}</h3>
      ) : (
        <CheckRow
          id={`suggested-${item.category.id}`}
          label={name}
          checked={page.ticks.has(item.category.id)}
          onToggle={() => {
            page.toggleCategory(item);
          }}
        />
      )}
      {subs.length > 0 && !open && (
        <ShowSubcategoriesButton
          count={subs.length}
          onOpen={() => {
            setOpen(true);
          }}
          firstNew={() => group.current?.querySelector('input')}
        />
      )}
      {open && (
        <div ref={group} role="group" aria-label={subcategoriesOfText(name)}>
          {subs.map((sub) => (
            <CheckRow
              key={sub.id}
              id={`suggested-${sub.id}`}
              label={sub.name}
              checked={page.ticks.has(sub.id)}
              indent
              onToggle={() => {
                page.toggleSub(item, sub.id);
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}
