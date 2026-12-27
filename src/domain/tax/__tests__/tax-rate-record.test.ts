import { describe, expect, it } from 'vitest';
import {
  parseTaxRateId,
  taxRateDisplay,
  taxRateFromThousandths,
  utcMillis,
  validateTaxRateDraft,
  type TaxRate,
  type TaxRateDraft,
  type TaxRateRecord,
} from '../..';

const rate = (n: number): TaxRate => {
  const r = taxRateFromThousandths(n);
  if (!r.ok) throw new Error('bad rate');
  return r.value;
};

const record = (over: Partial<Omit<TaxRateRecord, 'id'>> & { id?: string } = {}): TaxRateRecord => {
  const id = parseTaxRateId(over.id ?? 'r1');
  if (!id.ok) throw new Error('bad id');
  return {
    name: 'Nova Scotia HST',
    label: 'HST',
    rate: rate(14_000),
    isDefault: false,
    isArchived: false,
    sortOrder: 0,
    createdAt: utcMillis(1),
    updatedAt: utcMillis(1),
    ...over,
    id: id.value,
  };
};

const draft = (over: Partial<TaxRateDraft> = {}): TaxRateDraft => ({
  name: 'Ontario HST',
  label: 'HST',
  rateText: '13',
  isDefault: false,
  ...over,
});

describe('parseTaxRateId', () => {
  it('accepts a plain id and refuses empty or padded text', () => {
    expect(parseTaxRateId('r1').ok).toBe(true);
    expect(parseTaxRateId('').ok).toBe(false);
    expect(parseTaxRateId(' r1').ok).toBe(false);
  });
});

describe('validateTaxRateDraft', () => {
  it('trims Name and Label and reads the rate', () => {
    const result = validateTaxRateDraft(
      draft({ name: '  Ontario HST ', label: ' HST ' }),
      [],
      null,
    );
    expect(result).toEqual({
      ok: true,
      value: { name: 'Ontario HST', label: 'HST', rate: 13_000, isDefault: false },
    });
  });

  it('requires Name and Label, blank counts as empty', () => {
    const result = validateTaxRateDraft(draft({ name: '', label: '   ' }), [], null);
    expect(result).toEqual({ ok: false, error: ['name-required', 'label-required'] });
  });

  it('refuses a Name another rate has, live or archived, ignoring case and outer spaces', () => {
    const rates = [record(), record({ id: 'r2', name: 'Old', isArchived: true })];
    expect(validateTaxRateDraft(draft({ name: ' nova scotia hst ' }), rates, null)).toEqual({
      ok: false,
      error: ['name-taken'],
    });
    expect(validateTaxRateDraft(draft({ name: 'OLD' }), rates, null)).toEqual({
      ok: false,
      error: ['name-taken'],
    });
  });

  it('skips the rate being edited when checking the Name', () => {
    const editing = record();
    const result = validateTaxRateDraft(draft({ name: 'nova scotia hst' }), [editing], editing);
    expect(result.ok).toBe(true);
  });

  it('lets two rates share a Label', () => {
    const result = validateTaxRateDraft(draft({ label: 'HST' }), [record()], null);
    expect(result.ok).toBe(true);
  });

  it.each([
    ['0', 0],
    ['14.975', 14_975],
    ['99.999', 99_999],
  ])('accepts %s', (rateText, thousandths) => {
    const result = validateTaxRateDraft(draft({ rateText }), [], null);
    expect(result.ok && result.value.rate).toBe(thousandths);
  });

  it.each(['100', '-1', 'abc', '14.9751', ''])('gives rate-invalid for "%s"', (rateText) => {
    expect(validateTaxRateDraft(draft({ rateText }), [], null)).toEqual({
      ok: false,
      error: ['rate-invalid'],
    });
  });

  it('returns every problem at once', () => {
    const result = validateTaxRateDraft(draft({ name: '', label: '', rateText: 'x' }), [], null);
    expect(result).toEqual({
      ok: false,
      error: ['name-required', 'label-required', 'rate-invalid'],
    });
  });

  it('forces the default off when editing an archived rate', () => {
    const editing = record({ isArchived: true });
    const result = validateTaxRateDraft(draft({ isDefault: true }), [editing], editing);
    expect(result.ok && result.value.isDefault).toBe(false);
  });

  it('keeps the default when editing a live rate', () => {
    const editing = record();
    const result = validateTaxRateDraft(draft({ isDefault: true }), [editing], editing);
    expect(result.ok && result.value.isDefault).toBe(true);
  });
});

describe('taxRateDisplay', () => {
  it('shows the Label and the rate with a percent sign', () => {
    expect(taxRateDisplay({ label: 'HST', rate: rate(14_000) })).toBe('HST 14%');
    expect(taxRateDisplay({ label: 'QST', rate: rate(14_975) })).toBe('QST 14.975%');
    const comma = { decimal: ',', thousands: '.' };
    expect(taxRateDisplay({ label: 'QST', rate: rate(14_975) }, comma)).toBe('QST 14,975%');
    const typed = validateTaxRateDraft(draft({ rateText: '14,975' }), [], null, comma);
    expect(typed.ok && typed.value.rate).toBe(14_975);
  });

  it('shows the rate alone when there is no Label', () => {
    expect(taxRateDisplay({ label: '', rate: rate(14_000) })).toBe('14%');
  });
});
