import { type ReactNode } from 'react';

import { SettingsHubView } from './components/SettingsHubView';
import { useSettingsHub } from './hooks/use-settings-hub';

export interface SettingsHubPageProps {
  readonly onResetBookScope?: (() => void) | undefined;
  /** The Tax Rate list, shown in the Tax card while Tax is on (filled by the app). */
  readonly taxRates?: ReactNode;
}

/** Route-level page for `/settings`. */
export function SettingsHubPage({ onResetBookScope, taxRates }: SettingsHubPageProps) {
  const hub = useSettingsHub({ onResetBookScope });
  return <SettingsHubView {...hub} taxRates={taxRates} />;
}
