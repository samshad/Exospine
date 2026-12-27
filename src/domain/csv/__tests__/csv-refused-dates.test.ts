import { describe, expect, it } from 'vitest';
import { CSV_DATE_FORMATS, type CsvDateFormat, parseCsvDate } from '../index';

const formatText = (raw: string) =>
  `Failed to read the date: ${raw}. Use the 'Date Format' that matches your data.`;

/** The date read, with its time in seconds when it has one, or the reason it was refused. */
function read(raw: string, format: CsvDateFormat = 'auto'): string {
  const res = parseCsvDate(raw, format);
  if (!res.ok) return res.error;
  const { date, timeOfDay } = res.value;
  return timeOfDay === null ? date : `${date} ${String(timeOfDay)}`;
}

const yearFirst = (format: CsvDateFormat) => format.startsWith('YYYY');

describe('dates that banks write, refused on 967480ba (#693)', () => {
  it.each<[string, string]>([
    ['Dec 25, 26', '2026-12-25'],
    ['20261225', '2026-12-25'],
    ['25122026', 'Unreadable date'],
    ['20261345', 'Unreadable date'],
    ['12340412', 'Unreadable date'],
    ['18991231', 'Unreadable date'],
    ['19000101', '1900-01-01'],
    ['20991231', '2099-12-31'],
    ['21000101', 'Unreadable date'],
    ['25.12.2026 14:22:05', '2026-12-25 51725'],
    ['2026/12/25 14:22', '2026-12-25 51720'],
    ['25 Dec 2026 14:22', '2026-12-25 51720'],
    ['2026-12-25 9:05', '2026-12-25 32700'],
    ['2026-12-25 2:05 PM', '2026-12-25 50700'],
    ['2026-12-25, 14:22', '2026-12-25 51720'],
    ['Dec 25, 26 2:05pm', '2026-12-25 50700'],
    ['20261225 14:22', '2026-12-25 51720'],
  ])('%s gives %s under every Date Format', (raw, expected) => {
    for (const format of CSV_DATE_FORMATS) expect(read(raw, format)).toBe(expected);
  });

  it.each(['25/12/2026 14:22', '25/12/2026, 14:22', '25-12-2026 14:22'])(
    'reads %s day first; a month-first Date Format refuses the date',
    (raw) => {
      for (const format of CSV_DATE_FORMATS) {
        const expected = format.startsWith('MM') ? 'Unreadable date' : '2026-12-25 51720';
        expect(read(raw, format)).toBe(expected);
      }
    },
  );

  it('reads a time after a month-first date', () => {
    expect(read('12/25/2026 2:05 PM')).toBe('2026-12-25 50700');
    expect(read('12/25/2026 2:05 PM', 'DD/MM/YYYY')).toBe('Unreadable date');
  });

  it.each<[string, string]>([
    ['12:05 AM', '2026-12-25 300'],
    ['12:05 PM', '2026-12-25 43500'],
    ['11:59:59 pm', '2026-12-25 86399'],
    ['0:05 AM', 'Unreadable date'],
    ['13:00 PM', 'Unreadable date'],
    ['24:00', 'Unreadable date'],
    ['14:60', 'Unreadable date'],
  ])('a date with the time %s gives %s', (time, expected) => {
    expect(read(`25/12/2026 ${time}`)).toBe(expected);
  });

  it.each(['25/12/2026T14:22', '25/12/2026 14:22Z', '25/12/26 14:22', 'Ref 14:22'])(
    'refuses %s with the Date Format text',
    (raw) => {
      expect(read(raw)).toBe(formatText(raw));
    },
  );

  it.each(['25-Dec-26', '25 Dec 26'])('reads %s day first, but year first when chosen', (raw) => {
    for (const format of CSV_DATE_FORMATS) {
      expect(read(raw, format)).toBe(yearFirst(format) ? '2025-12-26' : '2026-12-25');
    }
  });

  it('reads 26-Dec-25 as 25 December 2026 with a year-first Date Format', () => {
    expect(read('26-Dec-25', 'YYYY-MM-DD')).toBe('2026-12-25');
    expect(read('26-Dec-25', 'YYYY/MM/DD')).toBe('2026-12-25');
    expect(read('26-Dec-25')).toBe('2025-12-26');
  });

  it.each(['25/12/26', '12/25/26', '25.12.26', '26-12-25'])(
    'does not guess the order of %s',
    (raw) => {
      expect(read(raw)).toBe(formatText(raw));
    },
  );

  it.each<[string, CsvDateFormat, string]>([
    ['25/12/26', 'DD/MM/YYYY', '2026-12-25'],
    ['25-12-26', 'DD-MM-YYYY', '2026-12-25'],
    ['25.12.26', 'DD.MM.YYYY', '2026-12-25'],
    ['25.12.26', 'DD/MM/YYYY', '2026-12-25'],
    ['12/25/26', 'MM/DD/YYYY', '2026-12-25'],
    ['12-25-26', 'MM-DD-YYYY', '2026-12-25'],
    ['26-12-25', 'YYYY-MM-DD', '2026-12-25'],
    ['26/12/25', 'YYYY/MM/DD', '2026-12-25'],
    ['25/12/26 14:22', 'DD/MM/YYYY', '2026-12-25 51720'],
    ['12/25/26', 'DD/MM/YYYY', 'Unreadable date'],
    ['29/02/26', 'DD/MM/YYYY', 'Unreadable date'],
    ['5/12/26', 'YYYY-MM-DD', formatText('5/12/26')],
    ['25.12.26', 'MM/DD/YYYY', formatText('25.12.26')],
    ['26.12.25', 'YYYY-MM-DD', formatText('26.12.25')],
    ['01/01/68', 'DD/MM/YYYY', '2068-01-01'],
    ['01/01/69', 'DD/MM/YYYY', '1969-01-01'],
    ['01/01/00', 'DD/MM/YYYY', '2000-01-01'],
  ])('%s with %s gives %s', (raw, format, expected) => {
    expect(read(raw, format)).toBe(expected);
  });
});

describe('date shapes that read today and had no test (#693 item 16)', () => {
  it.each<[string, CsvDateFormat, string]>([
    ['25.12.2026', 'auto', '2026-12-25'],
    ['5.3.2026', 'auto', '2026-03-05'],
    ['05.03.2026', 'DD.MM.YYYY', '2026-03-05'],
    ['2026/12/25', 'auto', '2026-12-25'],
    ['2026/3/5', 'YYYY/MM/DD', '2026-03-05'],
    ['05-03-2026', 'DD-MM-YYYY', '2026-03-05'],
    ['05-03-2026', 'MM-DD-YYYY', '2026-05-03'],
    ['12/25/2026', 'auto', '2026-12-25'],
    ['05/05/2026', 'auto', '2026-05-05'],
    ['25 Dec 2026', 'auto', '2026-12-25'],
    ['25-Dec-2026', 'auto', '2026-12-25'],
    ['December 25, 2026', 'auto', '2026-12-25'],
    ['5 sept 2026', 'auto', '2026-09-05'],
    ['2026-12-25T14:22:05Z', 'auto', '2026-12-25 51725'],
    ['2026-12-25T14:22:05.123Z', 'auto', '2026-12-25 51725'],
    ['2026-12-25T14:22+05:30', 'auto', '2026-12-25 51720'],
    ['2028-02-29', 'auto', '2028-02-29'],
    ['29.02.2028', 'auto', '2028-02-29'],
    ['2026-02-29', 'auto', 'Unreadable date'],
    ['29/02/2026', 'auto', 'Unreadable date'],
    ['29.02.2026', 'auto', 'Unreadable date'],
    ['2100-02-29', 'auto', 'Unreadable date'],
    ['2000-02-29', 'auto', '2000-02-29'],
    ['12/25/2026', 'DD/MM/YYYY', 'Unreadable date'],
  ])('%s with %s gives %s', (raw, format, expected) => {
    expect(read(raw, format)).toBe(expected);
  });

  it('refuses a named month with an impossible day, but blames the Date Format', () => {
    expect(read('31 Feb 2026')).toBe(formatText('31 Feb 2026'));
  });

  it('reads a dotted date day first even when a month-first format is chosen', () => {
    expect(read('05.03.2026', 'MM/DD/YYYY')).toBe('2026-03-05');
  });
});

describe('why eight digits can only be a year, a month and a day', () => {
  it('no day-first or month-first date of 1900 to 2099 is also a real year-first date', () => {
    const real = (y: number, m: number, d: number) => {
      const days = new Date(Date.UTC(2000, m, 0)).getUTCDate();
      return y >= 1 && m >= 1 && m <= 12 && d >= 1 && d <= days;
    };
    let clashes = 0;
    for (let year = 1900; year <= 2099; year++) {
      for (let a = 1; a <= 31; a++) {
        for (let b = 1; b <= 31; b++) {
          const text = `${String(a).padStart(2, '0')}${String(b).padStart(2, '0')}${String(year)}`;
          const asYearFirst = [text.slice(0, 4), text.slice(4, 6), text.slice(6)].map(Number);
          if (real(asYearFirst[0] ?? 0, asYearFirst[1] ?? 0, asYearFirst[2] ?? 0)) clashes++;
        }
      }
    }
    expect(clashes).toBe(0);
  });
});
