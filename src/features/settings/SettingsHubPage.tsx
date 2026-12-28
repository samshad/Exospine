import { useHeldHistory } from '@/shared/hooks/use-discard-blocker';
import { type ReactNode } from 'react';

import { SettingsHubView } from './components/SettingsHubView';
import { useSettingsHub } from './hooks/use-settings-hub';

export interface SettingsHubPageProps {
  readonly onResetBookScope?: (() => void) | undefined;
  /** The Tax Rate list, shown in the Tax card while Tax is on (filled by the app). */
  readonly taxRates?: ReactNode;
}

/**
 * Back does not leave the page while the Device is being cleared. Mounted only with the dialog,
 * since Settings also stands behind editors that have the one blocker of the page.
 */
function HoldBack({ busy }: { busy: () => boolean }) {
  useHeldHistory(busy);
  return null;
}

/** Route-level page for `/settings`. */
export function SettingsHubPage({ onResetBookScope, taxRates }: SettingsHubPageProps) {
  const hub = useSettingsHub({ onResetBookScope });
  return (
    <>
      {hub.clearDialogOpen && <HoldBack busy={hub.isClearRunning} />}
      <SettingsHubView {...hub} taxRates={taxRates} />
    </>
  );
}
