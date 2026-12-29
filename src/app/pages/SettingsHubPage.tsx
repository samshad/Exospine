// jscpd:ignore-start -- L3 route wrapper, same shape as DataBackupPage
import { ALL_BOOKS_SCOPE } from '@/domain';
import { SettingsHubPage as FeatureSettingsHubPage } from '@/features/settings';
import { SignInHubSlot } from '@/features/sync';
import { TaxRatesSection } from '@/features/tax';
import { Suspense } from 'react';

import { useBookScopeStore } from '../state/book-scope-store';

/** Thin app wrapper for `/settings` passing book-scope reset without cross-layer coupling. */
export function SettingsHubPage() {
  return (
    <Suspense fallback={null}>
      <FeatureSettingsHubPage
        taxRates={
          <Suspense fallback={null}>
            <TaxRatesSection />
          </Suspense>
        }
        dataBackupCard={(render) => (
          <Suspense fallback={render({})}>
            <SignInHubSlot render={render} />
          </Suspense>
        )}
        onResetBookScope={() => {
          useBookScopeStore.getState().setScope(ALL_BOOKS_SCOPE);
        }}
      />
    </Suspense>
  );
}
// jscpd:ignore-end
