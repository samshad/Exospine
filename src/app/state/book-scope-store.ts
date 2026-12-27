import { create } from 'zustand';

import { ALL_BOOKS_SCOPE, type BookScope } from '@/domain';

interface BookScopeState {
  scope: BookScope;
  setScope: (scope: BookScope) => void;
}

/** The viewed Book: shared UI state, never written to the database. */
export const useBookScopeStore = create<BookScopeState>((set) => ({
  scope: ALL_BOOKS_SCOPE,
  setScope: (scope) => {
    set({ scope });
  },
}));
