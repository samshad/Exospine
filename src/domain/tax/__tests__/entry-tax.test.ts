import { describe, expect, it } from 'vitest';
import {
  ENTRY_TAX_FIELDS,
  NO_TAX_FIELDS,
  PREFILLED_TAX,
  sameEntryTax,
  startEntryTax,
  withAmountChanged,
  withCalculated,
  withHandText,
  withPick,
} from '../..';
import { CAD, COMMA, POINT, cents, rateOf, snapshot, storedTax } from './entry-tax-fixtures';

describe('ENTRY_TAX_FIELDS and NO_TAX_FIELDS', () => {
  it('list the five tax fields, once', () => {
    expect(ENTRY_TAX_FIELDS).toEqual([
      'taxRateId',
      'taxLabel',
      'taxRate',
      'taxAmount',
      'taxIsManual',
    ]);
    expect(Object.keys(NO_TAX_FIELDS)).toEqual([...ENTRY_TAX_FIELDS]);
    expect(NO_TAX_FIELDS.taxIsManual).toBe(false);
  });
});

describe('startEntryTax', () => {
  it('starts a new Entry on a plain start pick', () => {
    expect(startEntryTax(null, undefined, POINT)).toEqual({
      pick: { kind: 'start', origin: 'plain' },
      handText: null,
      amountChanged: false,
      touched: false,
      stored: null,
    });
  });

  it('keeps the prefilled start apart', () => {
    expect(PREFILLED_TAX.pick).toEqual({ kind: 'start', origin: 'prefilled' });
    expect(PREFILLED_TAX.touched).toBe(false);
  });

  it('gives a rate pick for a stored rate with an id', () => {
    const stored = storedTax({
      taxRateId: 'hst',
      taxLabel: 'HST',
      taxRate: rateOf(14_000),
      taxAmount: cents(140),
    });
    const state = startEntryTax(stored, CAD, POINT);
    expect(state.pick).toEqual({ kind: 'rate', rate: snapshot(14_000) });
    expect(state.handText).toBeNull();
    expect(state.stored).toBe(stored);
  });

  it('reads a rate with an id and no label as an empty label', () => {
    const stored = storedTax({ taxRateId: 'hst', taxRate: rateOf(14_000), taxAmount: cents(140) });
    expect(startEntryTax(stored, CAD, POINT).pick).toEqual({
      kind: 'rate',
      rate: snapshot(14_000, ''),
    });
  });

  it('gives a rate pick for a stored label with no id', () => {
    const stored = storedTax({ taxLabel: 'GST', taxRate: rateOf(5000), taxAmount: cents(54) });
    expect(startEntryTax(stored, CAD, POINT).pick).toEqual({
      kind: 'rate',
      rate: snapshot(5000, 'GST', null),
    });
  });

  it('gives custom, in the person marks, for a rate with neither', () => {
    const stored = storedTax({ taxRate: rateOf(13_500), taxAmount: cents(135) });
    expect(startEntryTax(stored, CAD, COMMA).pick).toEqual({ kind: 'custom', rateText: '13,5' });
    expect(startEntryTax(stored, CAD, POINT).pick).toEqual({ kind: 'custom', rateText: '13.5' });
  });

  it('gives hand-only for a tax with no rate, with its typed text', () => {
    const stored = storedTax({ taxAmount: cents(129), taxIsManual: true });
    const state = startEntryTax(stored, CAD, COMMA);
    expect(state.pick).toEqual({ kind: 'hand-only' });
    expect(state.handText).toBe('1,29');
  });

  it('fills the typed text of a stored hand-only tax even when it is not flagged manual', () => {
    const stored = storedTax({ taxAmount: cents(129), taxIsManual: false });
    const state = startEntryTax(stored, CAD, POINT);
    expect(state.pick).toEqual({ kind: 'hand-only' });
    expect(state.handText).toBe('1.29');
  });

  it('gives none for a stored Entry with no tax', () => {
    expect(startEntryTax(storedTax(), CAD, POINT).pick).toEqual({ kind: 'none' });
  });

  it('keeps a hand-entered tax beside its rate', () => {
    const stored = storedTax({
      taxRateId: 'hst',
      taxLabel: 'HST',
      taxRate: rateOf(13_000),
      taxAmount: cents(129),
      taxIsManual: true,
    });
    const state = startEntryTax(stored, CAD, POINT);
    expect(state.pick.kind).toBe('rate');
    expect(state.handText).toBe('1.29');
  });

  it('treats a stored rate tax that is off the rate like a typed one', () => {
    const stored = storedTax({
      taxRateId: 'hst',
      taxLabel: 'HST',
      taxRate: rateOf(14_000),
      taxAmount: cents(139),
    });
    const state = startEntryTax(stored, CAD, POINT);
    expect(state.pick.kind).toBe('rate');
    expect(state.handText).toBe('1.39');
    expect(state.stored).toBe(stored);
  });

  it('leaves a stored rate tax that matches the rate calculated', () => {
    const stored = storedTax({
      taxRateId: 'hst',
      taxLabel: 'HST',
      taxRate: rateOf(14_000),
      taxAmount: cents(140),
    });
    expect(startEntryTax(stored, CAD, POINT).handText).toBeNull();
  });

  it('reads the currency of the Entry when none is passed', () => {
    const stored = storedTax({ taxAmount: cents(129), taxIsManual: true });
    expect(startEntryTax(stored, undefined, POINT).handText).toBe('1.29');
  });
});

describe('moves', () => {
  const start = startEntryTax(null, undefined, POINT);
  const rate = { kind: 'rate', rate: snapshot(14_000) } as const;

  it('withPick pins the pick and drops a typed tax (O7)', () => {
    const typed = withHandText(start, rate, '1.29');
    const moved = withPick(typed, { kind: 'none' });
    expect(moved).toMatchObject({
      pick: { kind: 'none' },
      handText: null,
      touched: true,
      amountChanged: false,
    });
  });

  it('withHandText stores the resolved pick and the text', () => {
    const moved = withHandText(start, rate, '1.29');
    expect(moved).toMatchObject({ pick: rate, handText: '1.29', touched: true });
  });

  it('withCalculated drops the typed tax and the flag', () => {
    const flagged = withAmountChanged(withHandText(start, rate, '1.29'));
    expect(flagged.amountChanged).toBe(true);
    expect(withCalculated(flagged, rate)).toMatchObject({
      handText: null,
      amountChanged: false,
      touched: true,
    });
  });

  it('withAmountChanged flags only a typed tax', () => {
    expect(withAmountChanged(start)).toBe(start);
    expect(withAmountChanged(withHandText(start, rate, '1.29')).amountChanged).toBe(true);
  });

  it('sameEntryTax compares the pick and the typed text', () => {
    expect(sameEntryTax(start, startEntryTax(null, undefined, POINT))).toBe(true);
    expect(sameEntryTax(start, withPick(start, rate))).toBe(false);
    expect(sameEntryTax(withPick(start, rate), withPick(start, rate))).toBe(true);
    expect(sameEntryTax(withHandText(start, rate, '1'), withHandText(start, rate, '2'))).toBe(
      false,
    );
    expect(
      sameEntryTax(
        withPick(start, { kind: 'rate', rate: snapshot(13_000) }),
        withPick(start, rate),
      ),
    ).toBe(false);
    expect(
      sameEntryTax(
        withPick(start, { kind: 'custom', rateText: '1' }),
        withPick(start, { kind: 'custom', rateText: '2' }),
      ),
    ).toBe(false);
  });
});
