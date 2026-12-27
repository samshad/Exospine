import { parseCivilDate } from '../dates/civil-date';
import { parseCustomReportStateText } from '../reports/report-state';
import { parseTaxFilingId } from '../tax/tax-filing';
import { taxRateFromThousandths } from '../tax/tax-rate';

export type FieldKind =
  | 'nonEmptyText'
  | 'civilDate'
  | 'nullableCivilDate'
  | 'taxFilingId'
  | 'reportState'
  | 'text'
  | 'nullableText'
  /** Text the row can do without: anything else reads as null and never refuses the row. */
  | 'optionalText'
  | 'int'
  /** A yes/no column added later: an `int`, and 0 when the file has no such key. */
  | 'addedFlag'
  | 'nonNegInt'
  | 'exponent'
  | 'taxRate'
  | 'nullableInt';

export type RowSpec = Readonly<Record<string, FieldKind>>;

function readField(raw: Record<string, unknown>, key: string, kind: FieldKind): unknown {
  const val = raw[key];
  switch (kind) {
    case 'nonEmptyText':
      return typeof val === 'string' && val.length > 0 ? val : undefined;
    case 'civilDate':
      return typeof val === 'string' && parseCivilDate(val).ok ? val : undefined;
    case 'nullableCivilDate':
      if (val === undefined || val === null) return null;
      return readField(raw, key, 'civilDate');
    case 'taxFilingId':
      return typeof val === 'string' && parseTaxFilingId(val).ok ? val : undefined;
    case 'reportState':
      return typeof val === 'string' && parseCustomReportStateText(val) !== null ? val : undefined;
    case 'text':
      return typeof val === 'string' ? val : undefined;
    case 'nullableText':
      if (val === undefined || val === null) return null;
      return typeof val === 'string' ? val : undefined;
    case 'optionalText':
      return typeof val === 'string' ? val : null;
    case 'addedFlag':
      return val === undefined ? 0 : readField(raw, key, 'int');
    case 'int':
      return typeof val === 'number' && Number.isInteger(val) ? val : undefined;
    case 'nonNegInt':
      return typeof val === 'number' && Number.isInteger(val) && val >= 0 ? val : undefined;
    case 'exponent':
      return typeof val === 'number' && Number.isInteger(val) && val >= 0 && val <= 8
        ? val
        : undefined;
    case 'taxRate':
      return typeof val === 'number' && taxRateFromThousandths(val).ok ? val : undefined;
    case 'nullableInt':
      if (val === undefined || val === null) return null;
      return typeof val === 'number' && Number.isInteger(val) ? val : undefined;
  }
}

export function parseRowWithSpec(raw: unknown, spec: RowSpec): Record<string, unknown> | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const source = raw as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [key, kind] of Object.entries(spec)) {
    const parsed = readField(source, key, kind);
    if (parsed === undefined) return null;
    out[key] = parsed;
  }
  return out;
}
