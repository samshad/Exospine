import { ReportsHub } from '@/features/reports';
import { FilingSection } from '@/features/tax';
import { type ComponentProps, Suspense } from 'react';

import { useBookScopeStore } from '../state/book-scope-store';
import { followingBookScope } from './following-book-scope';

const ScopedHub = followingBookScope(ReportsHub);

/**
 * The Reports hub, following the Book scope. Behind an editor dialog it gets that page's `address`.
 * Its Category tab sets the top bar's Book when "Open ↗" shows a Category's Entries. Its Tax tab
 * gets the filing section of the tax feature.
 */
export function ReportsHubPage(
  props: Omit<ComponentProps<typeof ScopedHub>, 'onTopBarScope' | 'filingSection'>,
) {
  const setScope = useBookScopeStore((state) => state.setScope);
  return (
    <ScopedHub
      {...props}
      onTopBarScope={setScope}
      filingSection={(slot) => (
        <Suspense fallback={null}>
          <FilingSection {...slot} />
        </Suspense>
      )}
    />
  );
}
