import { ALL_BOOKS_SCOPE, type BookScope } from '@/domain';
import { createContext, useContext } from 'react';

/** Sets the Book the top bar shows. The app frame provides it; without one it does nothing. */
export const TopBarScopeContext = createContext<(scope: BookScope) => void>(() => undefined);

/** The Book the top bar shows. The app frame provides it; without one it is All Books. */
export const ViewedScopeContext = createContext<BookScope>(ALL_BOOKS_SCOPE);

/** The Book in view, for a shared dialog whose page is not handed it. */
export function useViewedScope(): BookScope {
  return useContext(ViewedScopeContext);
}

/** The setter of the top bar's Book, for a link that opens a page which follows the top bar. */
export function useSetTopBarScope(): (scope: BookScope) => void {
  return useContext(TopBarScopeContext);
}
