import { civilDate, type CivilDate } from '../dates/civil-date';
import { monthNumber } from '../dates/month-names';
import { formatTimeOfDay, parseClockTime, parseTimeOfDay } from '../dates/time-of-day';
import { err, ok, type Result } from '../result';

export const CSV_DATE_FORMATS = [
  'auto',
  'YYYY-MM-DD',
  'MM/DD/YYYY',
  'DD/MM/YYYY',
  'YYYY/MM/DD',
  'DD.MM.YYYY',
  'DD-MM-YYYY',
  'MM-DD-YYYY',
] as const;

export type CsvDateFormat = (typeof CSV_DATE_FORMATS)[number];

export interface ParsedCsvDate {
  readonly date: CivilDate;
  readonly timeOfDay: number | null;
}

const YMD_DASH = /^(\d{4})-(\d{2})-(\d{2})$/;
const YMD_SLASH = /^(\d{4})\/(\d{1,2})\/(\d{1,2})$/;
/** Years 1900 to 2099 only: `12340412` is an account number, not a day in 1234. */
const YMD_PLAIN = /^((?:19|20)\d{2})(\d{2})(\d{2})$/;
const EIGHT_DIGITS = /^\d{8}$/;
const DMY_DOT = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/;
const NUMERIC_END_YEAR = /^(\d{1,2})([/-])(\d{1,2})\2(\d{4})$/;
const NUMERIC_SHORT_YEAR = /^(\d{1,2})([./-])(\d{1,2})\2(\d{2})$/;
const MONTH_DAY_YEAR = /^([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4}|\d{2})$/;
const DAY_MONTH_YEAR = /^(\d{1,2})[\s-]+([A-Za-z]+)[\s-]+(\d{4}|\d{2})$/;

/** A date, then a clock. A `T`, a fraction of a second and a zone belong to ISO dates only. */
const TIME_AT_END =
  /^(.+?)(T|,\s+|\s+)(\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AaPp][Mm])?)(\.\d+)?(Z|[+-]\d{2}:?\d{2})?$/;

function dateError(raw: string): string {
  return `Failed to read the date: ${raw}. Use the 'Date Format' that matches your data.`;
}

/** Parses HH:MM or HH:MM:SS into whole seconds since midnight (0 to 86,399). */
export function parseCsvTime(raw: string): Result<number | null, string> {
  if (raw.trim() === '') return ok(null);
  const seconds = parseTimeOfDay(raw);
  return seconds === null ? err('Invalid time') : ok(seconds);
}

/** Formats seconds since midnight as HH:MM, or HH:MM:SS when seconds are non-zero. */
export function formatCsvTime(seconds: number | null): string {
  return seconds === null ? '' : formatTimeOfDay(seconds);
}

/** 00 to 68 is 20YY and 69 to 99 is 19YY, so a file reads the same on any day. */
function fullYear(text: string): number {
  const year = Number(text);
  if (text.length === 4) return year;
  return year < 69 ? 2000 + year : 1900 + year;
}

const isYearFirst = (format: CsvDateFormat): boolean => format.startsWith('YYYY');

function parseNamedMonthDate(text: string, format: CsvDateFormat): CivilDate | null {
  const mdy = MONTH_DAY_YEAR.exec(text);
  const dmy = DAY_MONTH_YEAR.exec(text);
  const [first, word, last] = mdy ? [mdy[2], mdy[1], mdy[3]] : [dmy?.[1], dmy?.[2], dmy?.[3]];
  // With a year-first Date Format, `26-Dec-25` is 25 December 2026.
  const yearLeads = dmy && isYearFirst(format) && first?.length === 2 && last?.length === 2;
  const [day, year] = yearLeads ? [last, first] : [first, last];
  if (day === undefined || word === undefined || year === undefined) return null;
  const month = monthNumber(word);
  if (month === null) return null;
  const made = civilDate(fullYear(year), month, Number(day));
  return made.ok ? made.value : null;
}

const readDate = (year: number, month: number, day: number): Result<CivilDate, string> => {
  const made = civilDate(year, month, day);
  return made.ok ? ok(made.value) : err('Unreadable date');
};

/**
 * A date of numbers with a two-digit year, read in the order of the chosen Date Format. Null when
 * no format is chosen, or the format cannot hold these separators: dots are day first only.
 */
function parseShortYearDate(text: string, format: CsvDateFormat): Result<CivilDate, string> | null {
  const match = NUMERIC_SHORT_YEAR.exec(text);
  if (!match || format === 'auto') return null;
  const [, first = '', separator, second = '', third = ''] = match;
  const dayFirst = format.startsWith('DD');
  if (separator === '.' && !dayFirst) return null;
  if (isYearFirst(format)) {
    if (first.length !== 2) return null;
    return readDate(fullYear(first), Number(second), Number(third));
  }
  const [day, month] = dayFirst ? [first, second] : [second, first];
  return readDate(fullYear(third), Number(month), Number(day));
}

/** A date without its time: ISO, common formats, or the user-chosen Date Format. */
function parseDatePart(text: string, format: CsvDateFormat): Result<CivilDate, string> {
  const ymd = YMD_DASH.exec(text) ?? YMD_SLASH.exec(text) ?? YMD_PLAIN.exec(text);
  if (ymd) return readDate(Number(ymd[1]), Number(ymd[2]), Number(ymd[3]));
  if (EIGHT_DIGITS.test(text)) return err('Unreadable date');

  const dmyDot = DMY_DOT.exec(text);
  if (dmyDot) return readDate(Number(dmyDot[3]), Number(dmyDot[2]), Number(dmyDot[1]));

  const num = NUMERIC_END_YEAR.exec(text);
  if (num) {
    const p1 = Number(num[1]);
    const p2 = Number(num[3]);
    const year = Number(num[4]);

    let month: number;
    let day: number;
    if (format === 'MM/DD/YYYY' || format === 'MM-DD-YYYY') {
      month = p1;
      day = p2;
    } else if (format === 'DD/MM/YYYY' || format === 'DD-MM-YYYY') {
      day = p1;
      month = p2;
    } else if (p1 > 12 && p2 <= 12) {
      day = p1;
      month = p2;
    } else if (p2 > 12 && p1 <= 12) {
      month = p1;
      day = p2;
    } else if (p1 === p2 && p1 <= 12) {
      month = p1;
      day = p2;
    } else {
      return err(dateError(text));
    }

    return readDate(year, month, day);
  }

  const short = parseShortYearDate(text, format);
  if (short) return short;

  const named = parseNamedMonthDate(text, format);
  return named ? ok(named) : err(dateError(text));
}

/** Parses a date, with or without a time after it. */
export function parseCsvDate(
  raw: string,
  format: CsvDateFormat = 'auto',
): Result<ParsedCsvDate, string> {
  const trimmed = raw.trim();
  if (trimmed === '') return err(dateError(''));

  const [, datePart = trimmed, separator, clock, fraction, zone] = TIME_AT_END.exec(trimmed) ?? [];
  const isoOnly = separator === 'T' || fraction !== undefined || zone !== undefined;
  if (isoOnly && !YMD_DASH.test(datePart)) return err(dateError(trimmed));

  const date = parseDatePart(datePart, format);
  if (!date.ok) {
    return err(date.error === dateError(datePart) ? dateError(trimmed) : date.error);
  }
  if (clock === undefined) return ok({ date: date.value, timeOfDay: null });
  const timeOfDay = parseClockTime(clock);
  return timeOfDay === null ? err('Unreadable date') : ok({ date: date.value, timeOfDay });
}
