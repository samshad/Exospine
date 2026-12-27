import type { EntryEditField, EntryEditFields } from '@/db';

/** The core fields an edit writes; the form's sections add theirs (ADR 0027). */
export const ENTRY_CORE_FIELDS: EntryEditFields = [
  'accountId',
  'categoryId',
  'subcategoryId',
  'kind',
  'direction',
  'amount',
  'currency',
  'occurredOn',
  'timeOfDay',
  'title',
  'bookId',
  'transferGroup',
];

/** The core fields of a Transfer edit: the Entry's plus the note. */
export const TRANSFER_CORE_FIELDS: EntryEditFields = [...ENTRY_CORE_FIELDS, 'note'];

/** The Entry-form fields a conversion (a Transfer never counts, so its Budget links go too) to a Transfer clears. */
export const CONVERT_CLEARS: EntryEditFields = [
  'equivalentAmount',
  'equivalentCurrency',
  'manualBudgetId',
  'excludedBudgetIds',
];

/** An edit's field list: the core fields and the sections' own, each once. */
export function uniqueFields(...lists: readonly (readonly EntryEditField[])[]): EntryEditField[] {
  return [...new Set(lists.flat())];
}

/** An edit's field list with the core fields first, each once: never empty, so the edit statement accepts it. */
export function editFields(
  core: EntryEditFields,
  ...more: readonly (readonly EntryEditField[])[]
): EntryEditFields {
  const [first, ...rest] = uniqueFields(core, ...more);
  return [first ?? core[0], ...rest];
}
