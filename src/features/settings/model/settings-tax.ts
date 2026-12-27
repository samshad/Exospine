import { TAX_WORD } from '@/domain';

export const TAX_CARD_TITLE = TAX_WORD;
export const TAX_CARD_SUBTITLE =
  'Shows tax fields, tax chips and the Tax report. Books are not affected.';

/** The Settings Tax card: the Tax switch, its read/write state and the "Saved" flash. */
export interface SettingsTaxState {
  readonly enabled: boolean;
  readonly pending: boolean;
  readonly saved: boolean;
  readonly onToggle: (next: boolean) => void;
}
