import type { BookScope } from '@/domain';
import { type ComponentProps, type ComponentType, Suspense } from 'react';

import { useBookScopeStore } from '../state/book-scope-store';

/**
 * `Page` following the Book scope, loaded lazily; the wrapper takes the page's other props
 * (such as `address`). Build once per page at module level.
 */
export function followingBookScope<Page extends ComponentType<{ scope: BookScope }>>(Page: Page) {
  const Scoped: ComponentType<{ scope: BookScope }> = Page;
  return function BookScopedPage(props: Omit<ComponentProps<Page>, 'scope'>) {
    const scope = useBookScopeStore((state) => state.scope);
    return (
      <Suspense fallback={null}>
        <Scoped {...props} scope={scope} />
      </Suspense>
    );
  };
}
