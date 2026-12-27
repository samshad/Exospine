import { describe, expect, it } from 'vitest';
import { applyImportEdits, asksUnsignedAs, detectCsvFormat, parseCsvText } from '../index';
import { importFile, mustOk, planFile } from './csv-reading-fixtures';

function asked(amounts: readonly string[]) {
  const lines = ['Date,Description,Amount', ...amounts.map((a) => `2026-03-01,Row,${a}`)];
  const table = mustOk(parseCsvText(lines.join('\n')));
  const { bankMap } = detectCsvFormat(table);
  return [asksUnsignedAs(bankMap, table), bankMap.unsignedAs];
}

describe('the question beside CR and DR amounts (#693)', () => {
  it('is left out when every amount that counts has its mark', () => {
    expect(asked(['45.00 DR', '20.00 CR', '0.00', ''])[0]).toBe(false);
  });

  it('is asked, with nothing preselected, while one amount has no mark', () => {
    expect(asked(['45.00', '20.00 CR'])).toEqual([true, null]);
  });

  it('counts a marked amount neither with nor without a minus', () => {
    expect(asked(['-45.00', '20.00 CR', '21.00 CR'])).toEqual([true, 'inflow']);
  });

  it('is asked beside an amount in a currency that only the Import Check may know', () => {
    expect(asked(['20.00 CR', '45.00 PTS'])).toEqual([true, null]);
  });

  it('is asked as before when no amount counts', () => {
    expect(asked(['0.00', 'x'])[0]).toBe(true);
  });
});

describe('a marked amount whose currency waits for its Account', () => {
  const lines = ['Date,Description,Amount', '2026-03-01,Shop,$12.50 DR', '2026-03-02,Pay,$9.00 CR'];

  it('keeps its direction', () => {
    // A bare "$" with no currency of its own is read again in the Account's currency.
    const done = applyImportEdits(planFile(lines, 'CAD', { unsignedAs: 'outflow' }), {});
    expect(done.entriesToSave.map((e) => [e.amount, e.direction])).toEqual([
      [1250, 'outflow'],
      [900, 'inflow'],
    ]);
  });

  it('leaves Exospine files refusing CR, DR and a sign after the number', () => {
    const own = ['date,kind,account,currency,amount', '2026-03-01,standard,Cash,USD,12.50-'];
    const marked = ['date,kind,account,currency,amount', '2026-03-01,standard,Cash,USD,12.50 CR'];
    for (const file of [own, marked]) {
      expect(importFile(file, 'USD').skipped).toEqual(['Row 2: Unable to parse amount']);
    }
  });
});

describe('a tax or Equivalent cell with a mark', () => {
  it('gives its amount and leaves the direction to the amount', () => {
    const lines = [
      'Date,Description,Amount,tax_amount,tax_manual,equivalent_amount,equivalent_currency',
      '2026-03-01,Shop,12.50 DR,1.50 CR,true,11.00 CR,EUR',
    ];
    expect(applyImportEdits(planFile(lines, 'USD'), {}).entriesToSave).toMatchObject([
      { amount: 1250, direction: 'outflow', taxAmount: 150, equivalentAmount: 1100 },
    ]);
  });
});
