import { ALL_BOOKS_SCOPE } from '@/domain';
import { DataBackupPage as FeatureDataBackupPage } from '@/features/settings';
import { Suspense } from 'react';

import { useBookScopeStore } from '../state/book-scope-store';

/** Thin app wrapper for `/settings/data-backup` passing book-scope reset without cross-layer coupling. */
export function DataBackupPage() {
  return (
    <Suspense fallback={null}>
      <FeatureDataBackupPage
        onResetBookScope={() => {
          useBookScopeStore.getState().setScope(ALL_BOOKS_SCOPE);
        }}
      />
    </Suspense>
  );
}
