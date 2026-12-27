import { describe, expect, it } from 'vitest';

import {
  advanceFromMap,
  backToMap,
  createInitialImportState,
  parseAndDetectFile,
  updateBankMap,
} from '../model/import-state';

const ASK = 'Please select Money in or Money out before continuing.';

/** "Amount" has no minus, "Net" has one; "Way" is chosen by hand as a Direction column. */
const FILE = ['Date,Description,Amount,Net,Way', '2026-03-01,Row,5.00,-5.00,DEBIT'].join('\n');

const open = (text = FILE) => parseAndDetectFile(createInitialImportState(), 'card.csv', text);

describe('the answer to "Amounts without a minus sign are" (#693)', () => {
  it('is waited for', () => {
    const next = advanceFromMap(open());
    expect([next.step, next.error]).toEqual(['map', ASK]);
  });

  it('survives going forward and back', () => {
    const answered = updateBankMap(open(), { unsignedAs: 'outflow' });
    const back = backToMap(advanceFromMap(answered));
    expect([back.step, back.bankMap?.unsignedAs]).toEqual(['map', 'outflow']);
    expect(advanceFromMap(back).step).toBe('check');
  });

  it('survives a change to another column', () => {
    const answered = updateBankMap(open(), { unsignedAs: 'outflow' });
    const next = updateBankMap(answered, { titleColumn: null });
    expect(next.bankMap?.unsignedAs).toBe('outflow');
  });

  it('is preselected or asked again for another amount column', () => {
    const answered = updateBankMap(open(), { unsignedAs: 'outflow' });
    const net = updateBankMap(answered, { amountColumn: 'Net' });
    expect(net.bankMap?.unsignedAs).toBe('inflow');
    const turned = updateBankMap(net, { unsignedAs: 'outflow' });
    expect(updateBankMap(turned, { amountColumn: 'Amount' }).bankMap?.unsignedAs).toBeNull();
  });

  it('is asked again when a Direction column is chosen and taken away', () => {
    const answered = updateBankMap(open(), { unsignedAs: 'outflow' });
    const chosen = updateBankMap(answered, { directionColumn: 'Way' });
    expect(advanceFromMap(chosen).step).toBe('check');
    const removed = updateBankMap(chosen, { directionColumn: null });
    expect(removed.bankMap?.unsignedAs).toBeNull();
    expect(advanceFromMap(removed).error).toBe(ASK);
  });

  it('starts afresh with another file', () => {
    const answered = updateBankMap(open(), { unsignedAs: 'outflow' });
    const other = parseAndDetectFile(answered, 'other.csv', FILE);
    expect(other.bankMap?.unsignedAs).toBeNull();
  });
});
