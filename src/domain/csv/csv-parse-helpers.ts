import type { AccountType } from '../accounts/account';
import type { CivilDate } from '../dates/civil-date';
import { parseCivilDate } from '../dates/civil-date';
import { REPEAT_UNITS, type Entry, type RepeatUnit, type ScheduleKind } from '../entries/entry';
import {
  CATEGORY_KINDS,
  type CategoryKind,
  type Direction,
  type EntryKind,
  type EntryStatus,
} from '../entries/entry-facts';
import { oneOf } from '../one-of';
import { err, ok, type Result } from '../result';
import { CSV_LIMITS } from './csv-columns';
import type { CsvFormat } from './csv-detect';
import { normalizeHeader } from './csv-header-names';

export interface CellReader {
  getExact(headerName: string | null): string;
  getAlias(...aliases: string[]): string;
}

export function normKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
}

export function createCellReader(headers: readonly string[], cells: readonly string[]): CellReader {
  const exactMap = new Map<string, number>();
  const normMap = new Map<string, number>();
  headers.forEach((h, idx) => {
    if (!exactMap.has(h)) exactMap.set(h, idx);
    const nk = normalizeHeader(h);
    if (!normMap.has(nk)) normMap.set(nk, idx);
  });

  return {
    getExact(headerName: string | null): string {
      if (headerName === null) return '';
      const idx = exactMap.get(headerName) ?? normMap.get(normalizeHeader(headerName));
      return idx === undefined ? '' : (cells[idx] ?? '').trim();
    },
    getAlias(...aliases: string[]): string {
      for (const alias of aliases) {
        const idx = normMap.get(normalizeHeader(alias));
        if (idx !== undefined) return (cells[idx] ?? '').trim();
      }
      return '';
    },
  };
}

export function parseBoolFlag(raw: string): boolean {
  const v = raw.trim().toLowerCase();
  return v === 'true' || v === '1' || v === 'yes';
}

const LOAN_KINDS = new Set(['loan_principal', 'loan_payment', 'loan_forgiveness']);

export function parseImportKind(
  raw: string,
  format: CsvFormat,
  pairId: string,
): Result<EntryKind, string> {
  const k = normKey(raw);
  if (LOAN_KINDS.has(k)) return err('Loan entries are not supported yet');
  if (k === '') return ok(format === 'pre-v1' && pairId !== '' ? 'transfer' : 'standard');
  if (k === 'standard') return ok('standard');
  if (k === 'transfer') return ok('transfer');
  if (k === 'balance_correction') return ok('balance-correction');
  if (k === 'tax_settlement') return ok('tax-settlement');
  return err(`Unreadable kind: ${raw}`);
}

const ACCOUNT_TYPE_MAP: Readonly<Record<string, AccountType>> = {
  checking: 'checking',
  savings: 'savings',
  credit_card: 'credit-card',
  cash: 'cash',
  digital_wallet: 'digital-wallet',
  investment: 'investment',
  other: 'other',
};

export function parseImportAccountType(raw: string): AccountType {
  return ACCOUNT_TYPE_MAP[normKey(raw)] ?? 'other';
}

export function parseImportStatus(
  rawStatus: string,
  rawPaid: string,
  rawSkipped: string,
  format: CsvFormat,
): Result<EntryStatus, string> {
  if (format === 'pre-v1' && rawStatus === '') {
    if (parseBoolFlag(rawSkipped)) return ok('skipped');
    const paidLow = rawPaid.trim().toLowerCase();
    if (paidLow === 'false' || paidLow === '0' || paidLow === 'no') return ok('scheduled');
    return ok('posted');
  }
  const s = normKey(rawStatus);
  if (s === '' || s === 'posted') return ok('posted');
  if (s === 'scheduled') return ok('scheduled');
  if (s === 'skipped') return ok('skipped');
  return err(`Unreadable status: ${rawStatus}`);
}

export function parseImportDirection(raw: string): Result<Direction | null, string> {
  const d = normKey(raw);
  if (d === '') return ok(null);
  if (d === 'inflow' || d === 'in' || d === 'credit' || d === 'cr' || d === 'money_in') {
    return ok('inflow');
  }
  if (d === 'outflow' || d === 'out' || d === 'debit' || d === 'dr' || d === 'money_out') {
    return ok('outflow');
  }
  return err(`Unreadable direction: ${raw}`);
}

/** As parseImportDirection, for a bank file, which may write "Dr." and "Cr." with their dot. */
export function parseBankDirection(raw: string): Result<Direction | null, string> {
  const dotted = /^\s*(cr|dr)\.\s*$/i.exec(raw);
  return parseImportDirection(dotted?.[1] ?? raw);
}

export function parseImportScheduleKind(raw: string): Result<ScheduleKind | null, string> {
  const s = normKey(raw);
  if (s === '') return ok(null);
  if (s === 'upcoming') return ok('upcoming');
  if (s === 'repeating' || s === 'recurring' || s === 'repetitive') return ok('repeating');
  if (s === 'subscription') return ok('subscription');
  return err(`Unreadable schedule_kind: ${raw}`);
}

export function parseImportCategoryKind(raw: string): Result<CategoryKind | null, string> {
  const k = normKey(raw);
  if (k === '') return ok(null);
  const kind = oneOf(CATEGORY_KINDS, k);
  if (kind !== null) return ok(kind);
  return err(`Unreadable category_kind: ${raw}`);
}

export function parseImportColour(raw: string): number | null {
  const s = raw.trim();
  if (/^0x[0-9a-fA-F]{8}$/.test(s)) return Number.parseInt(s.slice(2), 16) >>> 0;
  if (/^#[0-9a-fA-F]{6}$/.test(s)) return Number.parseInt(`ff${s.slice(1)}`, 16) >>> 0;
  if (/^#[0-9a-fA-F]{8}$/.test(s)) return Number.parseInt(s.slice(1), 16) >>> 0;
  return null;
}

function parseOptionalIntInRange(
  raw: string,
  min: number,
  max: number,
  label: string,
): Result<number | null, string> {
  if (raw === '') return ok(null);
  if (!/^\d+$/.test(raw)) return err(`Unreadable ${label}: ${raw}`);
  const n = Number(raw);
  if (n < min || n > max) return err(`${label} out of range: ${raw}`);
  return ok(n);
}

function parseOptionalCivilDate(raw: string, label: string): Result<CivilDate | null, string> {
  if (raw === '') return ok(null);
  const res = parseCivilDate(raw);
  return res.ok ? ok(res.value) : err(`Unreadable ${label}: ${raw}`);
}

export function validateTextLimits(input: {
  title: string;
  note: string;
  icon: string;
  emoji: string;
  excludedBudgetsCount: number;
}): string | null {
  if (input.title.length > CSV_LIMITS.titleMax) return 'Title is too long';
  if (input.note.length > CSV_LIMITS.noteMax) return 'Note is too long';
  if (input.icon.length > CSV_LIMITS.iconMax) return 'Icon is too long';
  if (input.emoji.length > CSV_LIMITS.emojiMax) return 'Emoji is too long';
  if (input.excludedBudgetsCount > CSV_LIMITS.excludedBudgetsMax) {
    return 'Too many excluded budgets';
  }
  return null;
}

export type ParsedScheduleFields = Pick<
  Entry,
  | 'scheduleKind'
  | 'dueOn'
  | 'repeatEvery'
  | 'repeatUnit'
  | 'repeatEndOn'
  | 'nextOccurrenceCreated'
  | 'seriesId'
  | 'seriesOn'
  | 'seriesDay'
>;

export const NO_IMPORT_SCHEDULE: ParsedScheduleFields = {
  scheduleKind: null,
  dueOn: null,
  repeatEvery: null,
  repeatUnit: null,
  repeatEndOn: null,
  nextOccurrenceCreated: false,
  seriesId: null,
  seriesOn: null,
  seriesDay: null,
};

export function parseScheduleFields(
  reader: CellReader,
  format: CsvFormat,
): Result<ParsedScheduleFields, string> {
  if (format === 'bank') return ok(NO_IMPORT_SCHEDULE);
  const rawSched = format === 'pre-v1' ? reader.getAlias('type') : reader.getAlias('schedule_kind');
  const schedRes = parseImportScheduleKind(rawSched);
  if (!schedRes.ok) return schedRes;

  const dueRes = parseOptionalCivilDate(reader.getAlias('due_date'), 'due_date');
  if (!dueRes.ok) return dueRes;

  const repeatEveryRes = parseOptionalIntInRange(
    reader.getAlias('repeat_every'),
    CSV_LIMITS.repeatEveryMin,
    CSV_LIMITS.repeatEveryMax,
    'repeat_every',
  );
  if (!repeatEveryRes.ok) return repeatEveryRes;

  const rawUnit = normKey(reader.getAlias('repeat_unit'));
  if (rawUnit !== '' && !(REPEAT_UNITS as readonly string[]).includes(rawUnit)) {
    return err(`Unreadable repeat_unit: ${rawUnit}`);
  }
  const repeatUnit = rawUnit === '' ? null : (rawUnit as RepeatUnit);

  const repeatEndRes = parseOptionalCivilDate(reader.getAlias('repeat_end'), 'repeat_end');
  if (!repeatEndRes.ok) return repeatEndRes;

  const seriesOnRes = parseOptionalCivilDate(reader.getAlias('series_date'), 'series_date');
  if (!seriesOnRes.ok) return seriesOnRes;

  const seriesDayRes = parseOptionalIntInRange(
    reader.getAlias('series_day'),
    CSV_LIMITS.seriesDayMin,
    CSV_LIMITS.seriesDayMax,
    'series_day',
  );
  if (!seriesDayRes.ok) return seriesDayRes;

  return ok({
    scheduleKind: schedRes.value,
    dueOn: dueRes.value,
    repeatEvery: repeatEveryRes.value,
    repeatUnit,
    repeatEndOn: repeatEndRes.value,
    nextOccurrenceCreated: parseBoolFlag(reader.getAlias('next_created')),
    seriesId: reader.getAlias('series_id') || null,
    seriesOn: seriesOnRes.value,
    seriesDay: seriesDayRes.value,
  });
}
