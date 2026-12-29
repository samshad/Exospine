import {
  type RefusedSaves,
  useCustomCurrencies,
  useDevicePreference,
  useMainCurrency,
  useRefusedSaves,
  useSetDevicePreference,
} from '@/db';
import { RefusedNoteContext } from '@/components/domain/refused-saves-context';
import { UnsaidImportRefusal } from '@/features/settings';
import { Suspense, useCallback } from 'react';
import { Outlet } from 'react-router';
import { lazyNamed } from '@/shared/lib/lazy-page';

import { SaveBanner } from '../layouts/SaveBanner';
import { MainCurrencyPage } from '../pages/MainCurrencyPage';
import { OnboardingPage } from '../pages/OnboardingPage';
import { StorageFailurePage } from '../pages/StorageFailurePage';
import { useLeaveWarning } from '../providers/use-leave-warning';
import { useSaveNotice } from '../providers/use-save-notice';
import { useSignInReturn } from '../state/use-sign-in-return';

const RefusedNote = lazyNamed(() => import('../layouts/RefusedNote'), 'RefusedNote');

/**
 * Root layout. Holds the app back until the first-run steps are done, without
 * redirecting: the address stays what the user typed. Steps: Onboarding, then
 * the Main Currency. A failed read shows the Storage Failure page: a step is
 * passed only when its read succeeded and its value is there.
 *
 * It also waits for the Custom Currencies: without them no amount can be typed or
 * shown with the right decimals. Only a first read that fails shuts the app; a later
 * one keeps the list it has, and the open screen.
 */
export function FirstRunGate() {
  const onboarding = useDevicePreference('onboardingDone');
  const mainCurrency = useMainCurrency();
  const customCurrencies = useCustomCurrencies();
  const setPreference = useSetDevicePreference();
  // Every page sits under this layout, so the save warnings are mounted once, here.
  useLeaveWarning();
  useSaveNotice();
  useSignInReturn();
  // Held here and shown by the App Shell, so one that comes during /onboarding waits for the way back.
  const refusedSaves = useRefusedSaves();
  const { saves } = refusedSaves;
  const refusedNote = useCallback(
    (keys: readonly string[]) => (
      <Suspense fallback={null}>
        <RefusedNote keys={keys} saves={saves} />
      </Suspense>
    ),
    [saves],
  );

  const firstListFailure = customCurrencies.data === undefined ? customCurrencies.error : null;
  const failure = onboarding.error ?? mainCurrency.error ?? firstListFailure;
  if (failure) return <StorageFailurePage reason={failure.message} />;
  if (onboarding.isPending || mainCurrency.isPending || customCurrencies.isPending) return null;
  if (!onboarding.isSuccess || onboarding.data !== '1') {
    return (
      <>
        <SaveBanner />
        <OnboardingPage
          mode="first-run"
          onDone={() => {
            // After "Clear this device": a message about the data that is gone goes too.
            refusedSaves.dismissAll();
            setPreference.mutate({ key: 'onboardingDone', value: '1' });
          }}
        />
      </>
    );
  }
  if (!mainCurrency.isSuccess || mainCurrency.data === null) {
    return (
      <>
        <SaveBanner />
        <MainCurrencyPage />
      </>
    );
  }
  return (
    <>
      <RefusedNoteContext value={refusedNote}>
        <Outlet context={refusedSaves satisfies RefusedSaves} />
      </RefusedNoteContext>
      <Suspense fallback={null}>
        <UnsaidImportRefusal add={refusedSaves.add} />
      </Suspense>
    </>
  );
}
