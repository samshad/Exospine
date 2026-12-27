import { LoadError } from '@/components/domain';
import { ItemNotFound } from '@/components/domain/ItemNotFound';
import { BACK_TO_PLAN_TEXT } from '@/shared/lib/common-texts';
import type { Lookup } from '@/shared/lib/load-status';
import { PLAN_PATH } from '@/shared/lib/new-entry-address';
import type { ReactNode } from 'react';

/**
 * What an item's page shows for its lookup: a loading placeholder, the load error with Retry, the
 * "gone" view, or the loaded item. The texts come from the item's own text file.
 */
export function ItemPage<T>({
  lookup,
  loadingText,
  failedText,
  goneText,
  children,
}: {
  lookup: Lookup<'item', T>;
  loadingText: string;
  failedText: string;
  goneText: string;
  children: (item: T) => ReactNode;
}) {
  if (lookup.status === 'loading') {
    return (
      <div className="flex flex-col gap-4">
        <p className="text-sm text-muted-foreground">{loadingText}</p>
        <div aria-hidden="true" className="h-40 rounded-lg border" />
      </div>
    );
  }
  if (lookup.status === 'error') return <LoadError message={failedText} onRetry={lookup.retry} />;
  if (lookup.status === 'not-found')
    return <ItemNotFound text={goneText} backTo={PLAN_PATH} backText={BACK_TO_PLAN_TEXT} />;
  return children(lookup.item);
}
