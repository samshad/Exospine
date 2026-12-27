import { useSetTaxEnabled, useTaxEnabled } from '@/db/tax';

import type { SettingsTaxState } from '../model/settings-tax';
import { useSavedFlash } from './use-scheduled-settings';

/** Container hook for the Settings Tax card: the Tax switch and its "Saved" flash. */
export function useSettingsTax(): SettingsTaxState {
  const query = useTaxEnabled();
  const mutation = useSetTaxEnabled();
  const [saved, flashSaved] = useSavedFlash<'tax'>();

  return {
    enabled: query.data ?? false,
    pending: query.isPending || mutation.isPending,
    saved: saved !== null,
    onToggle: (next: boolean) => {
      if (mutation.isPending) return;
      void mutation.mutateAsync(next).then(() => {
        flashSaved('tax');
      });
    },
  };
}
