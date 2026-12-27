import { describe, expect, it } from 'vitest';
import { foldText } from '../..';

describe('foldText', () => {
  it('folds text with and without the joiner of a shown amount to the same text', () => {
    expect(foldText('Refund \u2212\u2060$12.50')).toBe(foldText('Refund \u2212$12.50'));
  });
  it('folds accents and case', () => {
    expect(foldText('Café')).toBe('cafe');
    expect(foldText('ÉCOLE Crème')).toBe('ecole creme');
  });
  it('keeps plain text and empty text', () => {
    expect(foldText('costco 12')).toBe('costco 12');
    expect(foldText('')).toBe('');
  });
});
