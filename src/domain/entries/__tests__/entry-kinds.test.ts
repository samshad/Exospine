import { describe, expect, it } from 'vitest';

import { parseImportKind } from '../../csv/csv-parse-helpers';

import {
  CATEGORY_KINDS,
  ENTRY_DIRECTIONS,
  ENTRY_KINDS,
  ENTRY_STATUSES,
  REPEAT_UNITS,
  SCHEDULE_KINDS,
} from '../..';

describe('Entry value lists', () => {
  it('lists every value of each union, in order', () => {
    expect(ENTRY_KINDS).toEqual([
      'standard',
      'transfer',
      'balance-correction',
      'loan-principal',
      'loan-payment',
      'loan-forgiveness',
      'tax-settlement',
    ]);
    expect(ENTRY_STATUSES).toEqual(['posted', 'scheduled', 'skipped']);
    expect(ENTRY_DIRECTIONS).toEqual(['inflow', 'outflow']);
    expect(SCHEDULE_KINDS).toEqual(['upcoming', 'repeating', 'subscription']);
    expect(REPEAT_UNITS).toEqual(['daily', 'weekly', 'monthly', 'yearly']);
  });
  it('lists the Category Kinds', () => {
    expect(CATEGORY_KINDS).toEqual(['income', 'expense']);
  });
});

it('keeps refusing the loan kinds when a CSV is imported (M3.3c)', () => {
  for (const raw of ['loan_principal', 'loan_payment', 'loan_forgiveness']) {
    expect(parseImportKind(raw, 'v1', '').ok).toBe(false);
  }
  expect(parseImportKind('standard', 'v1', '')).toEqual({ ok: true, value: 'standard' });
});
