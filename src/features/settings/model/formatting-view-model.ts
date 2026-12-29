import {
  type CurrencyCode,
  type CurrencyInfo,
  formatMoneyDisplay,
  formatPercent,
  type FormattingSettings,
  type PercentPrecision,
  resolveNumberMarks,
  type SeparatorError,
  type TimeFormat,
  WEEKDAY_NAMES,
} from '@/domain';
import { localeFirstDayOfWeek } from '@/shared/lib/first-day-of-week';

export interface FormattingPageState {
  readonly settings: FormattingSettings;
  readonly mainCurrency: CurrencyCode | null;
  readonly currencies: readonly CurrencyInfo[];
  readonly previewCurrency: CurrencyInfo;
  readonly detectedDay: string;
  readonly isSaving: boolean;
  readonly savedFlash: boolean;
  readonly customDialogOpen: boolean;
  readonly openCustomDialog: () => void;
  readonly closeCustomDialog: () => void;
  readonly onSelectMainCurrency: (code: CurrencyCode) => void;
  readonly onSelectNumberPreset: (preset: NumberFormatPresetId) => void;
  readonly onSaveCustomSeparators: (thousands: string, decimal: string) => void;
  readonly onChangeSymbolPosition: (position: 'before' | 'after') => void;
  readonly onChangeShortNumbers: (compact: boolean) => void;
  readonly onChangePercentPrecision: (precision: PercentPrecision) => void;
  readonly onChangeTimeFormat: (timeFormat: TimeFormat) => void;
  readonly onChangeFirstDayOfWeek: (firstDayOfWeek: number) => void;
}

export type NumberFormatChipId = 'system' | 'comma-dot' | 'dot-comma' | 'space-comma' | 'custom';
export type NumberFormatPresetId = Exclude<NumberFormatChipId, 'custom'>;

/** The choice that follows the device, as a chip, a segment or the start of one. */
export const SYSTEM_TEXT = 'System';

export const NUMBER_FORMAT_PRESETS: readonly {
  readonly id: NumberFormatPresetId;
  readonly label: string;
}[] = [
  { id: 'system', label: SYSTEM_TEXT },
  { id: 'comma-dot', label: '1,234.56' },
  { id: 'dot-comma', label: '1.234,56' },
  { id: 'space-comma', label: '1 234,56' },
];

const PRESET_MARKS: Record<
  Exclude<NumberFormatPresetId, 'system'>,
  { readonly thousands: string; readonly decimal: string }
> = {
  'comma-dot': { thousands: ',', decimal: '.' },
  'dot-comma': { thousands: '.', decimal: ',' },
  'space-comma': { thousands: ' ', decimal: ',' },
};

/** Returns which Number format chip is active for the given settings. */
export function activeNumberFormatChip(
  settings: Pick<
    FormattingSettings,
    'customNumberFormat' | 'thousandsSeparator' | 'decimalSeparator'
  >,
): NumberFormatChipId {
  if (!settings.customNumberFormat) return 'system';
  for (const [id, marks] of Object.entries(PRESET_MARKS)) {
    if (
      settings.thousandsSeparator === marks.thousands &&
      settings.decimalSeparator === marks.decimal
    ) {
      return id as NumberFormatPresetId;
    }
  }
  return 'custom';
}

/** Formats the Custom chip label, using "none" when thousands separator is empty. */
export function customChipLabel(
  settings: Pick<
    FormattingSettings,
    'customNumberFormat' | 'thousandsSeparator' | 'decimalSeparator'
  >,
): string {
  if (activeNumberFormatChip(settings) !== 'custom') return 'Custom…';
  const thousandsLabel = settings.thousandsSeparator === '' ? 'none' : settings.thousandsSeparator;
  return `Custom (${thousandsLabel} / ${settings.decimalSeparator})`;
}

/** Returns the settings patch for a built-in Number format preset chip. */
export function patchForNumberPreset(preset: NumberFormatPresetId): Partial<FormattingSettings> {
  if (preset === 'system') return { customNumberFormat: false };
  const marks = PRESET_MARKS[preset];
  return {
    customNumberFormat: true,
    thousandsSeparator: marks.thousands,
    decimalSeparator: marks.decimal,
  };
}

/** Maps a custom separator validation error to user-facing copy. */
export function separatorErrorMessage(error: SeparatorError): string {
  switch (error) {
    case 'empty-decimal':
      return 'Decimal separator cannot be empty.';
    case 'same-separator':
      return 'Thousands and decimal separators must be different.';
    case 'invalid-separator':
      return 'Use a single non-digit symbol (not +, -, *, /).';
  }
}

export interface PreviewSamples {
  readonly amountText: string;
  readonly percentText: string;
}

/** Builds live Preview card samples reflecting active formatting and currency. */
export function formatPreviewSamples(
  settings: FormattingSettings,
  currency: CurrencyInfo,
): PreviewSamples {
  const sampleMinor = 123456;
  const amountText = formatMoneyDisplay(sampleMinor, currency, {
    settings,
    compact: settings.shortNumbers === 'compact',
  });
  const marks = resolveNumberMarks(settings);
  const percentText = formatPercent(12.5, settings.percentPrecision, marks);
  return { amountText, percentText };
}

/** Formats a live sample amount for the CustomSeparatorDialog. */
export function formatCustomSeparatorPreview(
  settings: FormattingSettings,
  currency: CurrencyInfo,
  thousands: string,
  decimal: string,
): string {
  return formatMoneyDisplay(123456, currency, {
    settings: {
      ...settings,
      customNumberFormat: true,
      thousandsSeparator: thousands,
      decimalSeparator: decimal,
    },
  });
}

/** Detects the browser locale's first day of week name (e.g. "Sunday" or "Monday"). */
export function detectSystemFirstDay(localeTag?: string): string {
  return WEEKDAY_NAMES[localeFirstDayOfWeek(localeTag)] ?? WEEKDAY_NAMES[0];
}
