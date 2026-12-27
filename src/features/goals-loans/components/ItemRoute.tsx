import type { ReactNode } from 'react';
import { useParams } from 'react-router';

import type { Lookup } from '@/shared/lib/load-status';
import { ItemPage } from './ItemPage';

/**
 * An item's page address: the id comes from the address prop (behind a dialog it stands in for the
 * dialog's own) or from the route param `param`; `useLookup` finds the item, `ItemPage` shows it.
 */
export function ItemRoute<T>({
  id,
  param,
  useLookup,
  loadingText,
  failedText,
  goneText,
  children,
}: {
  id: string | undefined;
  param: string;
  useLookup: (rawId: string) => Lookup<'item', T>;
  loadingText: string;
  failedText: string;
  goneText: string;
  children: (item: T) => ReactNode;
}) {
  const params = useParams();
  const lookup = useLookup(id ?? params[param] ?? '');
  return (
    <ItemPage lookup={lookup} loadingText={loadingText} failedText={failedText} goneText={goneText}>
      {children}
    </ItemPage>
  );
}
