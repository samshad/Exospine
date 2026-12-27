import { useFormatting } from '@/components/domain';
import {
  useAccounts,
  useFormattingSettings,
  useMainCurrency,
  useSetMainCurrency,
  useUpdateFormattingSettings,
} from '@/db';
import {
  type CurrencyCode,
  DEFAULT_FORMATTING_SETTINGS,
  type FormattingSettings,
  orderCurrencies,
} from '@/domain';
import { deviceLocaleTag } from '@/shared/lib/first-day-of-week';
import { guardSecondPress } from '@/shared/lib/second-press';
import { useCallback, useEffect, useRef, useState } from 'react';

import {
  detectSystemFirstDay,
  type FormattingPageState,
  type NumberFormatPresetId,
  patchForNumberPreset,
} from '../model/formatting-view-model';
import { type CustomCurrencyFormState, useCustomCurrencyForm } from './use-custom-currency-form';

const FLASH_DURATION_MS = 2000;

export type FormattingPageViewState = FormattingPageState & CustomCurrencyFormState;

/** Container hook for `/settings/formatting`: reads DB settings, saves changes, and flashes "Saved". */
export function useFormattingPage(): FormattingPageViewState {
  const { data: dbSettings } = useFormattingSettings();
  const { data: mainCurrency = null } = useMainCurrency();
  const updateFormatting = useUpdateFormattingSettings();
  const setMainCurrency = useSetMainCurrency();
  const { currencies, findCurrency } = useFormatting();
  const accounts = useAccounts().data;

  const [savedFlash, setSavedFlash] = useState(false);
  const [customDialogOpen, setCustomDialogOpen] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) clearTimeout(timerRef.current);
    };
  }, []);

  const triggerSavedFlash = useCallback(() => {
    setSavedFlash(true);
    if (timerRef.current !== null) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      setSavedFlash(false);
    }, FLASH_DURATION_MS);
  }, []);

  const currencyForm = useCustomCurrencyForm(
    updateFormatting.isPending || setMainCurrency.isPending,
    triggerSavedFlash,
  );
  const { isSaving } = currencyForm;
  const settings = dbSettings ?? DEFAULT_FORMATTING_SETTINGS;
  const previewCode = mainCurrency ?? ('CAD' as CurrencyCode);
  const previewCurrency = findCurrency(previewCode);
  const detectedDay = detectSystemFirstDay(deviceLocaleTag());

  const patchSettings = useCallback(
    (patch: Partial<FormattingSettings>) => {
      if (isSaving) return;
      updateFormatting.mutate(patch, { onSuccess: triggerSavedFlash });
    },
    [isSaving, triggerSavedFlash, updateFormatting],
  );

  const onSelectMainCurrency = useCallback(
    (code: CurrencyCode) => {
      if (isSaving) return;
      void setMainCurrency.mutateAsync(code).then(triggerSavedFlash);
    },
    [isSaving, setMainCurrency, triggerSavedFlash],
  );

  const onSelectNumberPreset = useCallback(
    (preset: NumberFormatPresetId) => {
      patchSettings(patchForNumberPreset(preset));
    },
    [patchSettings],
  );

  const onSaveCustomSeparators = useCallback(
    (thousands: string, decimal: string) => {
      if (isSaving) return;
      void updateFormatting
        .mutateAsync({
          customNumberFormat: true,
          thousandsSeparator: thousands,
          decimalSeparator: decimal,
        })
        .then(() => {
          setCustomDialogOpen(false);
          guardSecondPress();
          triggerSavedFlash();
        });
    },
    [isSaving, triggerSavedFlash, updateFormatting],
  );

  return {
    settings,
    mainCurrency,
    currencies: orderCurrencies(
      currencies,
      (accounts ?? []).map((account) => account.currency),
      mainCurrency,
    ),
    previewCurrency,
    detectedDay,
    savedFlash,
    customDialogOpen,
    openCustomDialog: () => {
      setCustomDialogOpen(true);
    },
    closeCustomDialog: () => {
      setCustomDialogOpen(false);
    },
    onSelectMainCurrency,
    onSelectNumberPreset,
    onSaveCustomSeparators,
    onChangeSymbolPosition: (position) => {
      patchSettings({ symbolFirst: position === 'before' });
    },
    onChangeShortNumbers: (compact) => {
      patchSettings({ shortNumbers: compact ? 'compact' : 'none' });
    },
    onChangePercentPrecision: (percentPrecision) => {
      patchSettings({ percentPrecision });
    },
    onChangeTimeFormat: (timeFormat) => {
      patchSettings({ timeFormat });
    },
    onChangeFirstDayOfWeek: (firstDayOfWeek) => {
      patchSettings({ firstDayOfWeek });
    },
    ...currencyForm,
  };
}
