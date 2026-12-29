import {
  type CivilDate,
  type Entry,
  err,
  FUTURE_BALANCE_TEXT,
  isCorrectionDateRefused,
  ok,
  type Result,
  type UtcMillis,
} from '@/domain';

import type { EntryForm, FormErrors } from './entry-form';

/**
 * A Balance Correction after an edit: the stored row with only the date replaced, then the
 * sections' patch (the note) laid on. Amount, Account, Category and Book never change (B13).
 */
export function buildCorrectionFromForm(
  form: EntryForm,
  stored: Entry,
  now: UtcMillis,
  patch: Partial<Entry>,
  today: CivilDate,
): Result<Entry, FormErrors> {
  if (isCorrectionDateRefused(form.occurredOn, today, stored.occurredOn)) {
    return err({ date: FUTURE_BALANCE_TEXT });
  }
  return ok({ ...stored, occurredOn: form.occurredOn, ...patch, updatedAt: now });
}
