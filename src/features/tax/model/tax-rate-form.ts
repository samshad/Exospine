import type { LoadStatus } from '@/shared/lib/load-status';
import {
  defaultTaxRate,
  formatTaxRate,
  type NumberMarks,
  type TaxRateId,
  type TaxRateProblem,
  type TaxRateRecord,
  taxRateRangeText,
  utcMillis,
  validateTaxRateDraft,
} from '@/domain';
import type { EditorSessionControls } from '@/shared/hooks/use-editor-session';
import type { ArchiveInsteadDialogData } from '@/shared/lib/archive-instead';

import { clashText, LABEL_REQUIRED_TEXT, NAME_REQUIRED_TEXT } from './tax-rate-messages';

export interface TaxRateForm {
  readonly name: string;
  readonly label: string;
  readonly rateText: string;
  readonly isDefault: boolean;
}

/** The text under each field after Save; null while the field is fine. */
export interface TaxRateErrors {
  readonly name: string | null;
  readonly label: string | null;
  readonly rate: string | null;
}

/** What the Tax Rate editor View draws and calls; the hook fills it in. */
export interface TaxRateEditorData extends EditorSessionControls {
  readonly title: string;
  readonly loadFailed: boolean;
  readonly status: LoadStatus;
  readonly form: TaxRateForm;
  readonly errors: TaxRateErrors;
  /** An archived rate cannot be the Default: its switch is disabled and says why. */
  readonly defaultLocked: boolean;
  /** A saved rate can be archived or unarchived. */
  readonly archive: {
    readonly visible: boolean;
    readonly isArchived: boolean;
    readonly run: () => void;
  };
  /** A saved rate can be deleted at once. */
  readonly remove: { readonly visible: boolean; readonly run: () => void };
  readonly cantDelete: ArchiveInsteadDialogData;
  readonly change: (patch: Partial<TaxRateForm>) => void;
  readonly save: () => void;
}

export const EMPTY_FORM: TaxRateForm = { name: '', label: '', rateText: '', isDefault: false };
export const NO_ERRORS: TaxRateErrors = { name: null, label: null, rate: null };

/** The switch starts on the rate the app really uses as Default, not the raw stored mark. */
export function formFromRate(
  rate: TaxRateRecord,
  rates: readonly TaxRateRecord[],
  marks: NumberMarks,
): TaxRateForm {
  return {
    name: rate.name,
    label: rate.label,
    rateText: formatTaxRate(rate.rate, marks),
    isDefault: defaultTaxRate(rates)?.id === rate.id,
  };
}

export function isFormDirty(form: TaxRateForm, initial: TaxRateForm): boolean {
  return (
    form.name !== initial.name ||
    form.label !== initial.label ||
    form.rateText !== initial.rateText ||
    form.isDefault !== initial.isDefault
  );
}

export type BuiltTaxRate = { ok: true; rate: TaxRateRecord } | { ok: false; errors: TaxRateErrors };

function errorsOf(
  problems: readonly TaxRateProblem[],
  name: string,
  marks: NumberMarks,
): TaxRateErrors {
  const has = (problem: TaxRateProblem) => problems.includes(problem);
  return {
    name: has('name-taken')
      ? clashText(name.trim())
      : has('name-required')
        ? NAME_REQUIRED_TEXT
        : null,
    label: has('label-required') ? LABEL_REQUIRED_TEXT : null,
    rate: has('rate-invalid') ? taxRateRangeText(marks) : null,
  };
}

/** Checks the form; a stored rate keeps everything but its Name, Label, rate and default mark. */
export function buildTaxRate(
  form: TaxRateForm,
  context: {
    rates: readonly TaxRateRecord[];
    stored: TaxRateRecord | null;
    newId: TaxRateId;
    now: number;
    marks: NumberMarks;
  },
): BuiltTaxRate {
  const { rates, stored } = context;
  const checked = validateTaxRateDraft(form, rates, stored, context.marks);
  if (!checked.ok) return { ok: false, errors: errorsOf(checked.error, form.name, context.marks) };
  const fresh: TaxRateRecord = {
    ...checked.value,
    id: context.newId,
    isArchived: false,
    sortOrder: 0,
    createdAt: utcMillis(context.now),
    updatedAt: utcMillis(context.now),
  };
  return { ok: true, rate: stored === null ? fresh : { ...stored, ...checked.value } };
}
