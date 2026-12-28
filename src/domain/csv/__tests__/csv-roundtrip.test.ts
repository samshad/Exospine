import { describe, expect, it } from 'vitest';

import type { MinorUnits } from '../../money/money';
import { CSV_V1_HEADERS, encodeEntriesCsv, parseCsvText, type CsvExportRow } from '../index';
import {
  bizBook,
  checking,
  coffeeSub,
  foodCat,
  homeBook,
  mustOk,
  newerStandard,
  olderTransfer,
  scheduledCorrection,
  wallet,
} from './csv-roundtrip-fixtures';

describe('encodeEntriesCsv (43-column v1)', () => {
  it('encodes oldest first with canonical tokens, tax snapshots, equivalents, scheduled/skipped fields, and empty attachments', () => {
    const rows: CsvExportRow[] = [
      {
        entry: newerStandard,
        account: checking,
        category: foodCat,
        subcategory: coffeeSub,
        book: bizBook,
      },
      {
        entry: scheduledCorrection,
        account: wallet,
        category: null,
        subcategory: null,
        book: homeBook,
      },
      { entry: olderTransfer, account: wallet, category: null, subcategory: null, book: homeBook },
    ];

    const csv = encodeEntriesCsv(rows);
    // The formula guard is in the file itself; reading it back strips it.
    expect(csv).toContain("'=Coffee Shop");
    const parsed = mustOk(parseCsvText(csv));

    expect(parsed.headers).toEqual([...CSV_V1_HEADERS]);
    expect(parsed.rows).toHaveLength(3);

    // Oldest first: e-1, e-2, e-3
    const row1 = parsed.rows[0]?.cells ?? [];
    const row2 = parsed.rows[1]?.cells ?? [];
    const row3 = parsed.rows[2]?.cells ?? [];

    expect(row1[0]).toBe('e-1');
    expect(row1[3]).toBe('digital-wallet');
    expect(row1[4]).toBe('1500');
    expect(row1[10]).toBe('transfer');
    expect(row1[27]).toBe('tg-1');
    expect(row1[41]).toBe('');
    expect(row1[42]).toBe('');

    expect(row2[0]).toBe('e-2');
    expect(row2[3]).toBe('credit-card');
    expect(row2[4]).toBe('-11.50');
    expect(row2[6]).toBe('=Coffee Shop');
    expect(row2[9]).toBe('09:05:30');
    expect(row2[13]).toBe('Food');
    expect(row2[14]).toBe('Coffee');
    expect(row2[15]).toBe('expense');
    expect(row2[16]).toBe('0xffaabbcc');
    expect(row2[17]).toBe('utensils');
    expect(row2[18]).toBe('🍽️');
    expect(row2[19]).toBe('Studio');
    expect(row2[20]).toBe('HST');
    expect(row2[21]).toBe('15');
    expect(row2[22]).toBe('1.50');
    expect(row2[23]).toBe('true');
    expect(row2[24]).toBe('-10.00');
    expect(row2[25]).toBe('16.00');
    expect(row2[26]).toBe('CAD');
    expect(row2[30]).toBe('b-1');
    expect(row2[31]).toBe('b-2,b-3');
    expect(row2[41]).toBe('');
    expect(row2[42]).toBe('');

    expect(row3[0]).toBe('e-3');
    expect(row3[10]).toBe('balance-correction');
    expect(row3[12]).toBe('skipped');
    expect(row3[32]).toBe('repeating');
    expect(row3[33]).toBe('2026-12-10');
    expect(row3[34]).toBe('2');
    expect(row3[35]).toBe('monthly');
    expect(row3[36]).toBe('2027-12-10');
    expect(row3[37]).toBe('true');
    expect(row3[38]).toBe('ser-1');
    expect(row3[39]).toBe('2026-12-10');
    expect(row3[40]).toBe('10');
    expect(row3[42]).toBe('');
  });

  it('writes the interest of a Loan Payment last and keeps the full amount', () => {
    const entry = {
      ...newerStandard,
      kind: 'loan-payment' as const,
      amount: 88_000 as MinorUnits,
      loanInterestAmount: 4_667 as MinorUnits,
    };
    const rows = [{ entry, account: checking, category: null, subcategory: null, book: homeBook }];
    const cells = mustOk(parseCsvText(encodeEntriesCsv(rows))).rows[0]?.cells ?? [];

    expect(cells).toHaveLength(43);
    expect(cells[4]).toBe('-880.00');
    expect(cells[42]).toBe('46.67');
  });
});
