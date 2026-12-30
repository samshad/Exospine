import { ALL_BOOKS_SCOPE } from '@/domain';
import { DataBackupPage as FeatureDataBackupPage } from '@/features/settings';
import { SignInPageSlot } from '@/features/sync';
import { Suspense } from 'react';

import { useBookScopeStore } from '../state/book-scope-store';
import { useSavedReload } from '../update/use-saved-reload';

/** Thin app wrapper for `/settings/data-backup` passing book-scope reset without cross-layer coupling. */
export function DataBackupPage() {
  const { busy, reload } = useSavedReload();
  return (
    <Suspense fallback={null}>
      <FeatureDataBackupPage
        signIn={(openClearDevice) => (
          <Suspense fallback={null}>
            <SignInPageSlot openClearDevice={openClearDevice} reload={{ busy, run: reload }} />
          </Suspense>
        )}
        onResetBookScope={() => {
          useBookScopeStore.getState().setScope(ALL_BOOKS_SCOPE);
        }}
      />
    </Suspense>
  );
}
