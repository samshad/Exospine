import { describe, expect, it } from 'vitest';
import {
  directionFor,
  isRefund,
  isRefundOf,
  kindOfDirection,
  SIDE_ENTRY_KINDS,
  sideOf,
} from '../..';
import { entry, m } from '../../__tests__/entry-fixtures';

describe('SIDE_ENTRY_KINDS', () => {
  it('names the kinds that take a Side, and sideOf follows it', () => {
    expect([...SIDE_ENTRY_KINDS]).toEqual(['standard', 'loan-payment', 'loan-forgiveness']);
    for (const kind of ['standard', 'loan-payment', 'loan-forgiveness'] as const) {
      expect(sideOf(entry({ kind, categoryKind: 'expense' }))).toBe('expense');
    }
    for (const kind of ['transfer', 'balance-correction', 'loan-principal'] as const) {
      expect(sideOf(entry({ kind, categoryKind: 'expense' }))).toBeNull();
    }
  });
});

describe('isRefund and sideOf', () => {
  it('is a Refund when non-zero and Direction opposes Category Kind', () => {
    expect(isRefund(entry({ direction: 'inflow', categoryKind: 'expense' }))).toBe(true);
    expect(isRefund(entry({ direction: 'outflow', categoryKind: 'income' }))).toBe(true);
    expect(isRefund(entry({ direction: 'outflow', categoryKind: 'expense' }))).toBe(false);
    expect(isRefund(entry({ direction: 'inflow', categoryKind: 'income' }))).toBe(false);
  });

  it('is never a Refund at zero, uncategorised, or for Transfers and Corrections', () => {
    expect(isRefund(entry({ amount: 0, direction: 'inflow' }))).toBe(false);
    expect(isRefund(entry({ direction: 'inflow', categoryKind: null }))).toBe(false);
    expect(isRefund(entry({ direction: 'inflow', kind: 'transfer' }))).toBe(false);
    expect(isRefund(entry({ direction: 'inflow', kind: 'balance-correction' }))).toBe(false);
  });

  it('reports the Side only for standard categorised Entries', () => {
    expect(sideOf(entry({}))).toBe('expense');
    expect(sideOf(entry({ categoryKind: 'income' }))).toBe('income');
    expect(sideOf(entry({ categoryKind: null }))).toBeNull();
    expect(sideOf(entry({ kind: 'transfer' }))).toBeNull();
    expect(sideOf(entry({ kind: 'balance-correction' }))).toBeNull();
  });
});

describe('directionFor, kindOfDirection and isRefundOf', () => {
  it('maps each Kind to its Direction and a Refund to the opposite one', () => {
    expect(directionFor('expense', false)).toBe('outflow');
    expect(directionFor('income', false)).toBe('inflow');
    expect(directionFor('expense', true)).toBe('inflow');
    expect(directionFor('income', true)).toBe('outflow');
  });

  it('maps each Direction back to its Kind', () => {
    expect(kindOfDirection('outflow')).toBe('expense');
    expect(kindOfDirection('inflow')).toBe('income');
  });

  it('applies the Refund rule to bare facts, never at zero', () => {
    expect(isRefundOf('expense', 'inflow', m(500))).toBe(true);
    expect(isRefundOf('income', 'outflow', m(500))).toBe(true);
    expect(isRefundOf('expense', 'outflow', m(500))).toBe(false);
    expect(isRefundOf('expense', 'inflow', m(0))).toBe(false);
  });
});
