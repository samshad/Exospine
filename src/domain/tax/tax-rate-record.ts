import type { UtcMillis } from '../dates/instant';
import { DEFAULT_MARKS, type NumberMarks } from '../money/amount-text';
import { findNameClash } from '../name-key';
import { err, ok, type Result } from '../result';
import { formatTaxRate, parseTaxRate, type TaxRate } from './tax-rate';

/** Branded Tax Rate id; only stored ids are ever used. */
export type TaxRateId = string & { readonly __brand: 'TaxRateId' };

/** Non-empty, no leading or trailing spaces; the only way to make a TaxRateId from text. */
export function parseTaxRateId(raw: string): Result<TaxRateId, 'invalid-tax-rate-id'> {
  if (raw === '' || raw !== raw.trim()) return err('invalid-tax-rate-id');
  return ok(raw as TaxRateId);
}

/** A named rate a person keeps ("Nova Scotia HST", Label "HST", 14%). */
export interface TaxRateRecord {
  readonly id: TaxRateId;
  readonly name: string;
  readonly label: string;
  readonly rate: TaxRate;
  readonly isDefault: boolean;
  readonly isArchived: boolean;
  readonly sortOrder: number;
  readonly createdAt: UtcMillis;
  readonly updatedAt: UtcMillis;
}

export interface TaxRateDraft {
  readonly name: string;
  readonly label: string;
  readonly rateText: string;
  readonly isDefault: boolean;
}

export type TaxRateProblem = 'name-required' | 'label-required' | 'rate-invalid' | 'name-taken';

/** The checked draft, ready to save. */
interface ValidTaxRate {
  readonly name: string;
  readonly label: string;
  readonly rate: TaxRate;
  readonly isDefault: boolean;
}

/** Name and Label are trimmed and required; the Name is unique among all rates (live and archived); every problem is returned. */
export function validateTaxRateDraft(
  draft: TaxRateDraft,
  rates: readonly TaxRateRecord[],
  editing: TaxRateRecord | null,
  marks: NumberMarks = DEFAULT_MARKS,
): Result<ValidTaxRate, readonly TaxRateProblem[]> {
  const name = draft.name.trim();
  const label = draft.label.trim();
  const problems: TaxRateProblem[] = [];
  if (name === '') problems.push('name-required');
  else if (findNameClash(name, rates, editing?.id ?? null) !== null) problems.push('name-taken');
  if (label === '') problems.push('label-required');
  const rate = parseTaxRate(draft.rateText, marks);
  if (!rate.ok) problems.push('rate-invalid');
  if (problems.length > 0 || !rate.ok) return err(problems);
  return ok({ name, label, rate: rate.value, isDefault: draft.isDefault && !editing?.isArchived });
}

/** "HST 14%", "QST 14.975%"; without a Label "14%". */
export const taxRateDisplay = (
  rate: Pick<TaxRateRecord, 'label' | 'rate'>,
  marks: NumberMarks = DEFAULT_MARKS,
): string => `${rate.label === '' ? '' : `${rate.label} `}${formatTaxRate(rate.rate, marks)}%`;
