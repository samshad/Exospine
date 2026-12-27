import { type ReactNode } from 'react';

import { type SettingsTaxState, TAX_CARD_SUBTITLE, TAX_CARD_TITLE } from '../model/settings-tax';
import { SettingsCard } from './SettingsCard';
import { SettingSwitchRow } from './ScheduledEntriesRows';

export interface SettingsTaxCardProps {
  readonly tax: SettingsTaxState;
  /** The Tax Rate list, filled by the app; shown only while Tax is on. */
  readonly taxRates?: ReactNode;
}

/** Settings > Tax: one switch, and the Tax Rates slot below it while the switch is on. */
export function SettingsTaxCard({ tax, taxRates }: SettingsTaxCardProps) {
  return (
    <SettingsCard
      title={TAX_CARD_TITLE}
      description={TAX_CARD_SUBTITLE}
      contentClassName="flex flex-col gap-4"
    >
      <SettingSwitchRow
        id="tax-switch"
        label={TAX_CARD_TITLE}
        checked={tax.enabled}
        disabled={tax.pending}
        saved={tax.saved}
        onCheckedChange={tax.onToggle}
      />
      {tax.enabled ? taxRates : null}
    </SettingsCard>
  );
}
