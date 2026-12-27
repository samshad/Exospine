import type { RowSpec } from './backup-row-fields';

/** A `tax_filings` Backup row (02 §2.11): civil dates as text, a null label or Book means every one. */
export interface BackupTaxFilingRow {
  readonly id: string;
  readonly period_start: string;
  readonly period_end: string;
  readonly filed_on: string;
  readonly tax_label: string | null;
  readonly book_id: string | null;
  readonly note: string | null;
  readonly created_at: number;
  readonly updated_at: number;
  /** The kept figures as stored; null also for a Backup made before them. */
  readonly filed_figures: string | null;
}

export const TAX_FILING_ROW_SPEC: RowSpec = {
  id: 'taxFilingId',
  period_start: 'civilDate',
  period_end: 'civilDate',
  filed_on: 'civilDate',
  tax_label: 'nullableText',
  book_id: 'nullableText',
  note: 'nullableText',
  created_at: 'int',
  updated_at: 'int',
  filed_figures: 'optionalText',
};
