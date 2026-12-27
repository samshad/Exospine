import { currencyInfoFor, type CurrencyCode, DEFAULT_FORMATTING_SETTINGS } from '@/domain';
import { describe, expect, it } from 'vitest';

import {
  activeNumberFormatChip,
  customChipLabel,
  detectSystemFirstDay,
  formatPreviewSamples,
  patchForNumberPreset,
  separatorErrorMessage,
} from '../model/formatting-view-model';

const CAD = currencyInfoFor('CAD' as CurrencyCode);

describe('formatting-view-model', () => {
  it('identifies active number format chip and custom chip label', () => {
    expect(activeNumberFormatChip(DEFAULT_FORMATTING_SETTINGS)).toBe('system');
    expect(customChipLabel(DEFAULT_FORMATTING_SETTINGS)).toBe('Custom…');

    const eu = {
      ...DEFAULT_FORMATTING_SETTINGS,
      customNumberFormat: true,
      thousandsSeparator: '.',
      decimalSeparator: ',',
    };
    expect(activeNumberFormatChip(eu)).toBe('dot-comma');
    expect(customChipLabel(eu)).toBe('Custom…');

    const customNoThousands = {
      ...DEFAULT_FORMATTING_SETTINGS,
      customNumberFormat: true,
      thousandsSeparator: '',
      decimalSeparator: ',',
    };
    expect(activeNumberFormatChip(customNoThousands)).toBe('custom');
    expect(customChipLabel(customNoThousands)).toBe('Custom (none / ,)');
  });

  it('builds patches for number format presets', () => {
    expect(patchForNumberPreset('system')).toEqual({ customNumberFormat: false });
    expect(patchForNumberPreset('comma-dot')).toEqual({
      customNumberFormat: true,
      thousandsSeparator: ',',
      decimalSeparator: '.',
    });
    expect(patchForNumberPreset('dot-comma')).toEqual({
      customNumberFormat: true,
      thousandsSeparator: '.',
      decimalSeparator: ',',
    });
    expect(patchForNumberPreset('space-comma')).toEqual({
      customNumberFormat: true,
      thousandsSeparator: ' ',
      decimalSeparator: ',',
    });
  });

  it('maps separator validation errors to exact copy', () => {
    expect(separatorErrorMessage('empty-decimal')).toBe('Decimal separator cannot be empty.');
    expect(separatorErrorMessage('same-separator')).toBe(
      'Thousands and decimal separators must be different.',
    );
    expect(separatorErrorMessage('invalid-separator')).toBe(
      'Use a single non-digit symbol (not +, -, *, /).',
    );
  });

  it('formats live preview amount and percent samples', () => {
    const standard = formatPreviewSamples(DEFAULT_FORMATTING_SETTINGS, CAD);
    expect(standard.amountText).toBe('$1,234.56 CAD');
    expect(standard.percentText).toBe('13%');

    const compactAfter = formatPreviewSamples(
      {
        ...DEFAULT_FORMATTING_SETTINGS,
        customNumberFormat: true,
        thousandsSeparator: ' ',
        decimalSeparator: ',',
        symbolFirst: false,
        shortNumbers: 'compact',
        percentPrecision: 2,
      },
      CAD,
    );
    expect(compactAfter.amountText).toBe('1,2K $ CAD');
    expect(compactAfter.percentText).toBe('12,50%');
  });

  it('detects system first day of week from locale tag', () => {
    expect(detectSystemFirstDay('en-US')).toBe('Sunday');
    expect(detectSystemFirstDay('en-GB')).toBe('Monday');
  });
});
