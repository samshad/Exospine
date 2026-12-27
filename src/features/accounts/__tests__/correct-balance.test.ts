import { currencyRegistry } from '@/components/domain';
import type { Account, CivilDate, CurrencyCode } from '@/domain';
import { describe, expect, it } from 'vitest';

import {
  type CorrectionForm,
  checkCorrection,
  correctionDifference,
  correctionNegative,
} from '../model/correct-balance';

const found = currencyRegistry.find('CAD' as CurrencyCode);
if (!found.ok) throw new Error('CAD missing');
const CAD = found.value;
const TODAY = '2026-12-12' as CivilDate;
const ACCOUNT = {
  id: 'a1',
  type: 'checking',
  isClosed: false,
  currency: 'CAD',
  defaultBookId: null,
} as Account;
const CARD: Account = { ...ACCOUNT, type: 'credit-card' };
const FORM: CorrectionForm = { text: '100', negative: null, title: '', date: TODAY };

describe('correctionNegative', () => {
  it('follows the sign of the balance until the switch is touched', () => {
    expect(correctionNegative({ negative: null }, -500, 'checking')).toBe(true);
    expect(correctionNegative({ negative: null }, 500, 'checking')).toBe(false);
    expect(correctionNegative({ negative: false }, -500, 'checking')).toBe(false);
  });
  it('starts a Credit Card at 0.00 as money owed, as its starting balance does', () => {
    expect(correctionNegative({ negative: null }, 0, 'credit-card')).toBe(true);
    expect(correctionNegative({ negative: null }, 0, 'checking')).toBe(false);
    expect(correctionNegative({ negative: null }, 0, 'savings')).toBe(false);
    expect(correctionNegative({ negative: null }, 5000, 'credit-card')).toBe(false);
    expect(correctionNegative({ negative: false }, 0, 'credit-card')).toBe(false);
  });
});

describe('a Credit Card at 0.00', () => {
  const base = { account: CARD, info: CAD, balanceOnDate: 0, today: TODAY };
  const form = { ...FORM, text: '1200' };
  it('records a typed count as money owed', () => {
    expect(correctionDifference(form, CAD, 0, 'credit-card')).toBe(-120_000);
    expect(checkCorrection({ ...base, form })).toEqual({
      ok: true,
      plan: { kind: 'correction', direction: 'outflow', amount: 120_000 },
    });
  });
  it('still says that a count of zero matches', () => {
    expect(checkCorrection({ ...base, form: { ...FORM, text: '0' } })).toEqual({
      ok: true,
      plan: { kind: 'matches' },
    });
  });
});

describe('correctionDifference', () => {
  it('is the signed count minus the balance on the date', () => {
    expect(correctionDifference(FORM, CAD, 8000, 'checking')).toBe(2000);
    expect(correctionDifference({ ...FORM, text: '50' }, CAD, 8000, 'checking')).toBe(-3000);
    expect(correctionDifference({ ...FORM, text: '50' }, CAD, -5000, 'checking')).toBe(0);
  });
  it('is null while the count cannot be read', () => {
    expect(correctionDifference({ ...FORM, text: '' }, CAD, 8000, 'checking')).toBeNull();
    expect(correctionDifference({ ...FORM, text: 'abc' }, CAD, 8000, 'checking')).toBeNull();
  });
  it('accepts a count of zero', () => {
    expect(correctionDifference({ ...FORM, text: '0' }, CAD, 8000, 'checking')).toBe(-8000);
  });
});

describe('checkCorrection', () => {
  const base = { account: ACCOUNT, info: CAD, balanceOnDate: 8000, today: TODAY };
  it('points a typed minus to the switch', () => {
    const expected = {
      ok: false,
      errors: { counted: 'Type the amount without a minus sign and turn on Negative amount.' },
    };
    expect(checkCorrection({ ...base, form: { ...FORM, text: '-500' } })).toEqual(expected);
    expect(checkCorrection({ ...base, form: { ...FORM, text: '5-10' } })).toEqual(expected);
  });
  it('plans an inflow when the count is higher', () => {
    const result = checkCorrection({ ...base, form: FORM });
    expect(result).toEqual({
      ok: true,
      plan: { kind: 'correction', direction: 'inflow', amount: 2000 },
    });
  });
  it('plans nothing when the count matches', () => {
    const result = checkCorrection({ ...base, form: { ...FORM, text: '80' } });
    expect(result).toEqual({ ok: true, plan: { kind: 'matches' } });
  });
  it('refuses a future date and an unreadable count', () => {
    const future = checkCorrection({ ...base, form: { ...FORM, date: '2026-12-13' as CivilDate } });
    expect(future).toEqual({
      ok: false,
      errors: { date: "A counted balance can't be in the future." },
    });
    const bad = checkCorrection({ ...base, form: { ...FORM, text: 'x' } });
    expect(bad.ok).toBe(false);
  });
  it('asks for the counted balance when it is empty', () => {
    const empty = checkCorrection({ ...base, form: { ...FORM, text: '  ' } });
    expect(empty).toEqual({ ok: false, errors: { counted: 'Enter the balance you counted.' } });
  });
});
