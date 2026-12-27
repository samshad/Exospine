import { describe, expect, it } from 'vitest';

import { amountMessage } from '../../money/amount-message';
import { DEFAULT_MARKS } from '../../money/amount-text';
import { taxProblemErrors } from '../tax-problem-errors';
import { taxRateRangeText } from '../tax-rate-texts';
import { CAD } from './entry-tax-fixtures';
const texts = { invalid: 'invalid', exceeds: 'exceeds' };
const errorsOf = (problem: Parameters<typeof taxProblemErrors>[0]) =>
  taxProblemErrors(problem, CAD, DEFAULT_MARKS, texts);

describe('taxProblemErrors', () => {
  it('puts a bad rate under the rate', () => {
    expect(errorsOf({ kind: 'rate-invalid' })).toEqual({
      taxRate: taxRateRangeText(DEFAULT_MARKS),
    });
  });

  it('puts a bad or too large typed tax under the tax', () => {
    expect(errorsOf({ kind: 'tax-invalid' })).toEqual({ taxAmount: 'invalid' });
    expect(errorsOf({ kind: 'tax-exceeds-amount' })).toEqual({ taxAmount: 'exceeds' });
  });

  it('says what is wrong with a typed sum', () => {
    expect(errorsOf({ kind: 'tax-expression', code: 'divide-by-zero' })).toEqual({
      taxAmount: amountMessage('divide-by-zero', CAD, DEFAULT_MARKS),
    });
  });
});
