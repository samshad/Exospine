import { describe, expect, it } from 'vitest';
import { importFile } from './csv-reading-fixtures';

const file = (...rows: string[]) => ['Date,Description,Type,Amount', ...rows];

describe('a bank column named Type', () => {
  it('leaves the sign to decide when no Type is a direction', () => {
    expect(
      importFile(file('2026-03-01,Shop,Sale,-5.00', '2026-03-02,Thanks,Payment,20.00'), 'USD'),
    ).toEqual({
      stored: [
        ['Shop', 500, 'outflow'],
        ['Thanks', 2000, 'inflow'],
      ],
      skipped: [],
    });
  });

  it('leaves the sign to decide when some Types are directions and amounts carry a sign', () => {
    expect(
      importFile(file('2026-03-01,Shop,DEBIT,-5.00', '2026-03-02,Rent,ACH_DEBIT,-20.00'), 'USD'),
    ).toEqual({
      stored: [
        ['Shop', 500, 'outflow'],
        ['Rent', 2000, 'outflow'],
      ],
      skipped: [],
    });
  });

  it('never stores money out as money in when no amount carries a sign', () => {
    const { stored, skipped } = importFile(
      file('2026-03-01,Shop,DEBIT,5.00', '2026-03-02,Pay,CREDIT,20.00', '2026-03-03,ATM,FEE,2.00'),
      'USD',
    );
    expect(stored).toEqual([
      ['Shop', 500, 'outflow'],
      ['Pay', 2000, 'inflow'],
    ]);
    expect(skipped).toHaveLength(1);
  });

  it('lets a real direction column beat the sign, as a card statement needs', () => {
    expect(
      importFile(file('2026-03-01,Shop,DEBIT,5.00', '2026-03-02,Thanks,CREDIT,-20.00'), 'USD')
        .stored,
    ).toEqual([
      ['Shop', 500, 'outflow'],
      ['Thanks', 2000, 'inflow'],
    ]);
  });
});
