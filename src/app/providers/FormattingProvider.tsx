import { buildFormattingValue, FormattingContext } from '@/components/domain';
import { useCustomCurrencies, useFormattingSettings } from '@/db';
import { DEFAULT_FORMATTING_SETTINGS } from '@/domain';
import { type ReactNode, useMemo } from 'react';

interface FormattingProviderProps {
  children: ReactNode;
}

/** Feeds live formatting settings and Custom Currencies from SQLite into FormattingContext. */
export function FormattingProvider({ children }: FormattingProviderProps) {
  const settingsQuery = useFormattingSettings();
  const customQuery = useCustomCurrencies();
  const settings = settingsQuery.data ?? DEFAULT_FORMATTING_SETTINGS;
  const custom = customQuery.data;
  // Fetched once, well or badly: a failed read, or a second try after it, never shuts a control.
  const ready = settingsQuery.isFetched;
  const value = useMemo(
    () => buildFormattingValue(settings, custom ?? [], ready),
    [settings, custom, ready],
  );

  return <FormattingContext.Provider value={value}>{children}</FormattingContext.Provider>;
}
