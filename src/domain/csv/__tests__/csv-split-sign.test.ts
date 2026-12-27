import { describe, expect, it } from 'vitest';
import { importFile } from './csv-reading-fixtures';

/** Records what split Debit and Credit columns store today for a signed amount. */
describe('a signed amount in a Debit or a Credit column', () => {
  it.each([
    ['-12.50', '', 'outflow'],
    ['(12.50)', '', 'outflow'],
    ['-12.50', '0.00', 'outflow'],
    ['', '-12.50', 'inflow'],
    ['', '(12.50)', 'inflow'],
    ['0.00', '-12.50', 'inflow'],
  ])('debit "%s", credit "%s" is an %s', (debit, credit, direction) => {
    const lines = ['Date,Description,Debit,Credit', `2026-03-01,Row,${debit},${credit}`];
    expect(importFile(lines, 'USD')).toEqual({ stored: [['Row', 1250, direction]], skipped: [] });
  });
});
