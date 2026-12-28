import { describe, expect, it } from 'vitest';
import {
  convertTaxFacts,
  entryTaxFigures,
  hasEntryTax,
  resolvedPick,
  startEntryTax,
  taxFieldsOnSave,
  taxWord,
  validateTaxFields,
  withAmountChanged,
  withHandText,
  withPick,
  type EntryTaxState,
  type TaxPick,
  type TaxStartInput,
} from '../..';
import {
  CAD,
  COMMA,
  JPY,
  POINT,
  cents,
  rateOf,
  record,
  snapshot,
  storedTax,
} from './entry-tax-fixtures';

const rate = (thousandths: number, label = 'HST', id: string | null = 'hst') =>
  ({ kind: 'rate', rate: snapshot(thousandths, label, id) }) as const;

const figures = (
  pick: Exclude<TaxPick, { kind: 'start' }>,
  hand: string | null,
  amount: number | null,
) => entryTaxFigures(pick, hand, amount === null ? null : cents(amount), CAD, POINT);

describe('entryTaxFigures', () => {
  it('works 14% out of 11.40 as 1.40', () => {
    expect(figures(rate(14_000), null, 1140)).toEqual({
      ok: true,
      value: { rate: rateOf(14_000), tax: 140, preTax: 1000 },
    });
  });

  it('works 13% out of 11.30 as 1.30', () => {
    expect(figures(rate(13_000), null, 1130)).toMatchObject({
      ok: true,
      value: { tax: 130, preTax: 1000 },
    });
  });

  it('keeps three decimals of the rate', () => {
    expect(figures(rate(14_975, 'QST', 'q'), null, 50000)).toMatchObject({
      ok: true,
      value: { tax: 6512 },
    });
  });

  it('gives 0 for 0% and still has tax', () => {
    expect(figures(rate(0), null, 1000)).toMatchObject({
      ok: true,
      value: { tax: 0, preTax: 1000 },
    });
    expect(hasEntryTax(rate(0))).toBe(true);
    expect(hasEntryTax({ kind: 'none' })).toBe(false);
  });

  it('rounds half away from zero', () => {
    // at 20% the tax is amount / 6: 0.5 and 1.5 are exact halves
    expect(figures(rate(20_000), null, 3)).toMatchObject({ ok: true, value: { tax: 1 } });
    expect(figures(rate(20_000), null, 9)).toMatchObject({ ok: true, value: { tax: 2 } });
    expect(figures(rate(20_000), null, 2)).toMatchObject({ ok: true, value: { tax: 0 } });
  });

  it('works in a currency with no decimals', () => {
    expect(entryTaxFigures(rate(10_000), null, cents(1100), JPY, POINT)).toMatchObject({
      ok: true,
      value: { tax: 100, preTax: 1000 },
    });
  });

  it('reads a Custom rate with the person marks', () => {
    const pick: TaxPick = { kind: 'custom', rateText: '13,5' };
    expect(entryTaxFigures(pick, null, cents(1135), CAD, COMMA)).toMatchObject({
      ok: true,
      value: { rate: rateOf(13_500), tax: 135 },
    });
  });

  it('refuses a Custom rate that does not read', () => {
    expect(figures({ kind: 'custom', rateText: 'abc' }, null, 1000)).toEqual({
      ok: false,
      error: { kind: 'rate-invalid' },
    });
    expect(figures({ kind: 'custom', rateText: '' }, null, 1000)).toEqual({
      ok: false,
      error: { kind: 'rate-invalid' },
    });
  });

  it('gives null with no amount or No tax', () => {
    expect(figures(rate(14_000), null, null)).toEqual({ ok: true, value: null });
    expect(figures({ kind: 'none' }, null, 1000)).toEqual({ ok: true, value: null });
    expect(figures({ kind: 'custom', rateText: 'abc' }, null, null)).toEqual({
      ok: true,
      value: null,
    });
  });

  it('reads a typed tax, sums included, and 0', () => {
    expect(figures(rate(13_000), '1.20+0.09', 1130)).toMatchObject({
      ok: true,
      value: { tax: 129, preTax: 1001 },
    });
    expect(figures(rate(13_000), '0', 1130)).toMatchObject({ ok: true, value: { tax: 0 } });
    expect(figures({ kind: 'hand-only' }, '1.29', 1130)).toMatchObject({
      ok: true,
      value: { rate: null, tax: 129 },
    });
  });

  it('refuses an empty, non-number or negative typed tax', () => {
    for (const text of ['', 'abc', '-1']) {
      expect(figures(rate(13_000), text, 1130)).toEqual({
        ok: false,
        error: { kind: 'tax-invalid' },
      });
    }
  });

  it('passes on the decimals problem of a currency with no decimals', () => {
    expect(entryTaxFigures(rate(10_000), '1.5', cents(1100), JPY, POINT)).toEqual({
      ok: false,
      error: { kind: 'tax-expression', code: 'too-many-decimals' },
    });
  });

  it('refuses a typed tax above the amount', () => {
    expect(figures(rate(13_000), '12', 1130)).toEqual({
      ok: false,
      error: { kind: 'tax-exceeds-amount' },
    });
  });

  it('refuses a hand-only pick with no typed tax', () => {
    expect(figures({ kind: 'hand-only' }, null, 1130)).toEqual({
      ok: false,
      error: { kind: 'tax-invalid' },
    });
  });
});

describe('resolvedPick', () => {
  const input: Omit<TaxStartInput, 'origin'> = {
    bookKind: 'business',
    taxEnabled: true,
    defaultRate: record('hst', 'Nova Scotia HST', 'HST', 14_000, { isDefault: true }),
  };
  const fresh = startEntryTax(null, undefined, POINT);

  it('settles a start pick through the start rule', () => {
    expect(resolvedPick(fresh, input)).toEqual(rate(14_000));
    expect(resolvedPick(fresh, { ...input, bookKind: 'personal' })).toEqual({ kind: 'none' });
  });

  it('leaves another pick as it is', () => {
    expect(resolvedPick(withPick(fresh, { kind: 'none' }), input)).toEqual({ kind: 'none' });
  });

  it('keeps HST and the typed tax after a Book change to Home once the person edited it', () => {
    const resolved = resolvedPick(fresh, input);
    const state = withHandText(fresh, resolved, '1.29');
    const home = resolvedPick(state, { ...input, bookKind: 'personal' });
    expect(home).toEqual(rate(14_000));
    expect(state.handText).toBe('1.29');
    expect(state.touched).toBe(true);
  });
});

describe('taxFieldsOnSave', () => {
  const save = (state: EntryTaxState, pick: Exclude<TaxPick, { kind: 'start' }>, amount: number) =>
    taxFieldsOnSave(state, pick, cents(amount), CAD, POINT);
  const fresh = startEntryTax(null, undefined, POINT);
  const check = (amount: number, fields: ReturnType<typeof save>) => {
    expect(validateTaxFields({ amount: cents(amount), ...fields })).toEqual({
      ok: true,
      value: true,
    });
  };

  it('saves a rate with id, label, rate, tax and the manual flag', () => {
    const fields = save(withPick(fresh, rate(14_000)), rate(14_000), 1140);
    expect(fields).toEqual({
      taxRateId: 'hst',
      taxLabel: 'HST',
      taxRate: rateOf(14_000),
      taxAmount: 140,
      taxIsManual: false,
    });
    check(1140, fields);
  });

  it('writes a label of an old rate as null, never an empty string', () => {
    const pick = rate(14_000, '');
    const fields = save(withPick(fresh, pick), pick, 1140);
    expect(fields.taxLabel).toBeNull();
    expect(fields.taxRateId).toBe('hst');
    check(1140, fields);
  });

  it('saves Custom with no id and no label', () => {
    const pick: TaxPick = { kind: 'custom', rateText: '13' };
    const fields = save(withPick(fresh, pick), pick, 1130);
    expect(fields).toEqual({
      taxRateId: null,
      taxLabel: null,
      taxRate: rateOf(13_000),
      taxAmount: 130,
      taxIsManual: false,
    });
    check(1130, fields);
  });

  it('saves No tax as the no-tax set', () => {
    const fields = save(withPick(fresh, { kind: 'none' }), { kind: 'none' }, 1000);
    expect(fields).toEqual({
      taxRateId: null,
      taxLabel: null,
      taxRate: null,
      taxAmount: null,
      taxIsManual: false,
    });
    check(1000, fields);
  });

  it('saves a typed tax beside its rate as manual', () => {
    const pick = rate(13_000);
    const fields = save(withHandText(fresh, pick, '1.29'), pick, 1130);
    expect(fields).toMatchObject({
      taxRateId: 'hst',
      taxRate: rateOf(13_000),
      taxAmount: 129,
      taxIsManual: true,
    });
    check(1130, fields);
  });

  it('saves hand-only as tax and manual only', () => {
    const fields = save(
      withHandText(fresh, { kind: 'hand-only' }, '1.29'),
      { kind: 'hand-only' },
      1130,
    );
    expect(fields).toEqual({
      taxRateId: null,
      taxLabel: null,
      taxRate: null,
      taxAmount: 129,
      taxIsManual: true,
    });
    check(1130, fields);
  });

  it('keeps stored fields byte for byte when untouched with the same amount', () => {
    const stored = storedTax({
      taxRateId: 'hst',
      taxLabel: 'HST',
      taxRate: rateOf(14_000),
      taxAmount: cents(141),
    });
    const state = startEntryTax(stored, CAD, POINT);
    const fields = save(state, state.pick as Exclude<TaxPick, { kind: 'start' }>, 1140);
    expect(fields).toEqual({
      taxRateId: 'hst',
      taxLabel: 'HST',
      taxRate: rateOf(14_000),
      taxAmount: 141,
      taxIsManual: false,
    });
    check(1140, fields);
  });

  it('recomputes at the snapshot rate when the amount changed', () => {
    const stored = storedTax({
      taxRateId: 'hst',
      taxLabel: 'HST',
      taxRate: rateOf(14_000),
      taxAmount: cents(140),
    });
    const state = startEntryTax(stored, CAD, POINT);
    const fields = save(state, state.pick as Exclude<TaxPick, { kind: 'start' }>, 2280);
    expect(fields).toMatchObject({ taxRate: rateOf(14_000), taxAmount: 280 });
    check(2280, fields);
  });

  it('keeps a typed tax when the amount changes, and refuses it when it no longer fits', () => {
    const stored = storedTax({
      amount: cents(1130),
      taxRateId: 'hst',
      taxLabel: 'HST',
      taxRate: rateOf(13_000),
      taxAmount: cents(129),
      taxIsManual: true,
    });
    const state = withAmountChanged(startEntryTax(stored, CAD, POINT));
    const pick = state.pick as Exclude<TaxPick, { kind: 'start' }>;
    expect(state.amountChanged).toBe(true);
    const fields = save(state, pick, 1103);
    expect(fields).toMatchObject({ taxAmount: 129, taxIsManual: true });
    check(1103, fields);
    expect(entryTaxFigures(pick, state.handText, cents(100), CAD, POINT)).toEqual({
      ok: false,
      error: { kind: 'tax-exceeds-amount' },
    });
  });

  it('keeps a hand-only tax while it fits', () => {
    const stored = storedTax({ taxAmount: cents(129), taxIsManual: true });
    const state = startEntryTax(stored, CAD, POINT);
    const fields = save(state, { kind: 'hand-only' }, 1000);
    expect(fields).toMatchObject({ taxAmount: 129, taxIsManual: true });
    check(1000, fields);
  });

  it('keeps the stored fields of a non-standard Entry', () => {
    const stored = storedTax({ kind: 'transfer', taxAmount: cents(5), taxIsManual: true });
    const state = withPick(startEntryTax(stored, CAD, POINT), rate(14_000));
    expect(save(state, rate(14_000), 9999)).toEqual({
      taxRateId: null,
      taxLabel: null,
      taxRate: null,
      taxAmount: 5,
      taxIsManual: true,
    });
  });
});

describe('taxWord', () => {
  it('is the label of the rate, else Tax', () => {
    expect(taxWord(rate(14_000))).toBe('HST');
    expect(taxWord(rate(14_000, ''))).toBe('Tax');
    expect(taxWord({ kind: 'custom', rateText: '5' })).toBe('Tax');
    expect(taxWord({ kind: 'hand-only' })).toBe('Tax');
  });
});

describe('convertTaxFacts', () => {
  const facts = (
    pick: Exclude<TaxPick, { kind: 'start' }>,
    hand: string | null,
    amount: number | null,
  ) => convertTaxFacts(pick, hand, amount === null ? null : cents(amount), CAD, POINT);

  it('is null without tax', () => {
    expect(facts({ kind: 'none' }, null, 1130)).toBeNull();
  });

  it('gives the display of a labelled rate and its tax', () => {
    expect(facts(rate(13_000), null, 1130)).toEqual({ display: 'HST 13%', rate: null, tax: 130 });
  });

  it('gives the Custom rate', () => {
    expect(facts({ kind: 'custom', rateText: '13' }, null, 1130)).toEqual({
      display: null,
      rate: rateOf(13_000),
      tax: 130,
    });
  });

  it('gives the bare rate of a stored rate with no label', () => {
    expect(facts(rate(13_000, ''), null, 1130)).toEqual({
      display: null,
      rate: rateOf(13_000),
      tax: 130,
    });
  });

  it('gives only the tax for a hand-entered tax with no rate', () => {
    expect(facts({ kind: 'hand-only' }, '1.29', 1130)).toEqual({
      display: null,
      rate: null,
      tax: 129,
    });
  });

  it('gives a null tax when the amount cannot be read, and keeps a 0% rate', () => {
    expect(facts(rate(13_000), null, null)).toEqual({ display: 'HST 13%', rate: null, tax: null });
    expect(facts(rate(0), null, 1000)).toEqual({ display: 'HST 0%', rate: null, tax: 0 });
  });
});
