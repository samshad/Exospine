import { describe, expect, it } from 'vitest';
import { parseCsvText } from '../index';
import { mustOk } from './csv-reading-fixtures';

const read = (lines: readonly string[]) => {
  const { headerRowNumber, rows } = mustOk(parseCsvText(lines.join('\n')));
  return { headerRowNumber, rowNumbers: rows.map((r) => r.rowNumber) };
};

const ROW = '01.03.2026;-5,00;Tee';
const NEXT = '02.03.2026;-9,00;Brot';
const THIRD = '03.03.2026;-4,00;Obst';
const BALANCE = 'Saldo;01.03.2026;95,00';
const NAMES = 'Buchtag;Umsatz;Zweck';
/** Neither the date nor the amount can be read. */
const BROKEN = '32.13.2026;5,0O;Tee';
const TITLE = 'Konto;12345678;Stand;2026';

const every = (lines: readonly string[]) => ({
  headerRowNumber: null,
  rowNumbers: lines.map((_line, at) => at + 1),
});

describe('a dated line in another column, with few transactions below it', () => {
  it('does not pass one balance title over unknown names for one transaction as short', () => {
    const lines = [BALANCE, NAMES, ROW];
    expect(read(lines)).toEqual(every(lines));
  });

  it('passes it over when the one transaction fills more cells than the title', () => {
    const lines = [BALANCE, 'Buchtag;Umsatz;Zweck;Wer', `${ROW};Ada`];
    expect(read(lines)).toEqual({ headerRowNumber: 2, rowNumbers: [3] });
  });

  it('keeps one transaction above a wide text row and a total line', () => {
    const lines = [ROW, 'Konto;zwei;in;EUR', 'Summe;31.03.2026;-14,00'];
    expect(read(lines)).toEqual(every(lines));
  });

  it('never passes more dated lines than transactions, also with known names', () => {
    const lines = [BALANCE, BALANCE, 'Date;Amount;Text', ROW];
    expect(read(lines)).toEqual(every(lines));
  });

  it('passes it over when two transactions stand below the names', () => {
    expect(read([BALANCE, NAMES, ROW, NEXT])).toEqual({ headerRowNumber: 2, rowNumbers: [3, 4] });
  });

  it('passes it over above known names with one transaction', () => {
    expect(read([BALANCE, 'Date;Amount;Text', ROW])).toEqual({
      headerRowNumber: 2,
      rowNumbers: [3],
    });
  });

  it.each([[[ROW]], [[ROW, NEXT]], [[ROW, NEXT, THIRD]]])(
    'keeps every row when a text row and a total line follow %j',
    (above) => {
      const lines = [...above, 'Konto;zwei;EUR', 'Summe;31.03.2026;-14,00'];
      expect(read(lines)).toEqual(every(lines));
    },
  );
});

describe('a row whose date and amount cannot be read', () => {
  it.each([BROKEN, '26-Dec-25x;20.00- kr;Tee', 'kr 1 234;32.13.2026;Tee'])(
    'leaves the names above %s as the header and lists the row',
    (broken) => {
      expect(read([NAMES, broken, NEXT])).toEqual({ headerRowNumber: 1, rowNumbers: [2, 3] });
    },
  );

  const ONE_VALUE = '26-Dec-25;n/a;Tee';

  it('is data with one value cell: listed without a header', () => {
    const lines = [ONE_VALUE, NEXT];
    expect(read(lines)).toEqual(every(lines));
  });

  it('is data with one value cell: listed below unknown names, which stay', () => {
    expect(read([NAMES, ONE_VALUE, NEXT])).toEqual({ headerRowNumber: 1, rowNumbers: [2, 3] });
  });

  it('is listed in a file with no header row', () => {
    const lines = [BROKEN, NEXT];
    expect(read(lines)).toEqual(every(lines));
  });

  it('is listed when the file has no readable transaction at all', () => {
    const lines = [BROKEN, BROKEN];
    expect(read(lines)).toEqual(every(lines));
    expect(read([NAMES, ...lines])).toEqual({ headerRowNumber: 1, rowNumbers: [2, 3] });
  });

  it('is data also when its one date has more letters than digits', () => {
    const lines = ['1 December 2026;open;Tee', '2 December 2026;open;Brot'];
    expect(read(lines)).toEqual(every(lines));
  });

  // Known loss: nothing tells this row from a title row with numbers in it.
  it('is dropped when a text row stands between it and the transactions', () => {
    expect(read([BROKEN, 'Konto;zwei;EUR', ROW, NEXT])).toEqual({
      headerRowNumber: 2,
      rowNumbers: [3, 4],
    });
  });
});

describe('numbers above and inside the header row', () => {
  it('passes a title with an account number and a year above unknown names', () => {
    expect(read([TITLE, NAMES, ROW, NEXT])).toEqual({ headerRowNumber: 2, rowNumbers: [3, 4] });
  });

  it('keeps every row below such a title when no transaction can be read', () => {
    const lines = [TITLE, NAMES, BROKEN, BROKEN];
    expect(read(lines)).toEqual(every(lines));
  });

  it('keeps names with one digit among many letters as the header', () => {
    const names = 'Last 4;Address 1;Betrag';
    expect(read([names, ROW])).toEqual({ headerRowNumber: 1, rowNumbers: [2] });
    expect(read([names])).toEqual({ headerRowNumber: 1, rowNumbers: [] });
  });
});
