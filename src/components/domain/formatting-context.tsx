import {
  type CurrencyCode,
  type CurrencyInfo,
  currencyInfoFor,
  currencyLookup,
  type CurrencyRegistry,
  type CustomCurrency,
  DEFAULT_FORMATTING_SETTINGS,
  DEFAULT_MARKS,
  type FormattingSettings,
  type NumberMarks,
  olderTypedMarksOf,
  registryWithFallback,
  resolveNumberMarks,
} from '@/domain';
import { createContext, useContext } from 'react';

import { currencyRegistry, ISO_CURRENCIES } from './currency-registry';

export interface FormattingContextValue {
  readonly settings: FormattingSettings;
  readonly marks: NumberMarks;
  /** The marks a stored bound without marks of its own was typed in (ADR 0047). */
  readonly olderMarks: NumberMarks;
  /** False only until the settings are first read; true after a failed read, so nothing stays shut. */
  readonly ready: boolean;
  readonly currencies: readonly CurrencyInfo[];
  readonly registry: CurrencyRegistry;
  readonly findCurrency: (code: CurrencyCode) => CurrencyInfo;
}

const DEFAULT_CONTEXT: FormattingContextValue = {
  settings: DEFAULT_FORMATTING_SETTINGS,
  marks: DEFAULT_MARKS,
  olderMarks: DEFAULT_MARKS,
  ready: true,
  currencies: ISO_CURRENCIES,
  registry: currencyRegistry,
  findCurrency: currencyInfoFor,
};

/** Pure React context for active formatting settings and merged ISO + Custom Currencies. */
export const FormattingContext = createContext<FormattingContextValue>(DEFAULT_CONTEXT);

/** Builds a FormattingContextValue from active settings and Custom Currencies. */
export function buildFormattingValue(
  settings: FormattingSettings,
  customCurrencies: readonly CustomCurrency[],
  ready = true,
): FormattingContextValue {
  const registry = registryWithFallback(customCurrencies);
  return {
    settings,
    marks: resolveNumberMarks(settings),
    olderMarks: olderTypedMarksOf(settings),
    ready,
    currencies: registry.all(),
    registry,
    findCurrency: currencyLookup(registry),
  };
}

/** Reads the active formatting settings and merged currency registry. */
export function useFormatting(): FormattingContextValue {
  return useContext(FormattingContext);
}
