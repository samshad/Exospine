import type { BookScope } from '@/domain';

import { EntriesPageView } from './components/EntriesPageView';
import { useEntriesPage } from './hooks/use-entries-page';
import type { ListAddress } from './hooks/use-list-filter';

/**
 * Route-level page: calls the Container hook and hands its result to the View. The Book scope comes
 * from the app. `address` is set when the list sits behind an editor dialog: it then reads that
 * page's filter and never changes it.
 */
export function EntriesPage({ scope, address }: { scope: BookScope; address?: ListAddress }) {
  return <EntriesPageView page={useEntriesPage(scope, address)} />;
}
