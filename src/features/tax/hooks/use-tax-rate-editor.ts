import { runSave, useFormatting } from '@/components/domain';
import { useCreateTaxRate, useTaxRates, useUpdateTaxRate } from '@/db';
import { parseTaxRateId, type TaxRateId, type TaxRateRecord } from '@/domain';
import { useEditorSession } from '@/shared/hooks/use-editor-session';
import { editorTarget } from '@/shared/hooks/use-editor-target';
import { manageRowActions } from '@/shared/hooks/use-refused-delete';
import { deviceNow } from '@/shared/lib/device-clock';
import { foldQueryStatus } from '@/shared/lib/load-status';
import { newId } from '@/shared/lib/new-id';
import { useState } from 'react';

import {
  buildTaxRate,
  EMPTY_FORM,
  formFromRate,
  isFormDirty,
  NO_ERRORS,
  type TaxRateEditorData,
  type TaxRateErrors,
  type TaxRateForm,
} from '../model/tax-rate-form';
import { editorTitle, saveFailedText } from '../model/tax-rate-messages';
import { useTaxRateArchive } from './use-tax-rate-archive';
import { useTaxRateDelete } from './use-tax-rate-delete';

/** A new Tax Rate id. It throws if the id maker ever gives one that is not a Tax Rate id (as `newBudgetId`). */
function newTaxRateId(): TaxRateId {
  const id = parseTaxRateId(newId());
  if (!id.ok) throw new Error('newId gave an id that is not a Tax Rate id');
  return id.value;
}

/** Container for the Tax Rate editor: loads the rates, owns the form, saves, then closes. */
export function useTaxRateEditor(onClose: () => void, editId?: string): TaxRateEditorData {
  const { editing, parsedId } = editorTarget(editId, parseTaxRateId);
  const { marks } = useFormatting();
  const rates = useTaxRates();
  const create = useCreateTaxRate();
  const update = useUpdateTaxRate();
  const [newRateId] = useState(newTaxRateId);
  const [edits, setEdits] = useState<Partial<TaxRateForm>>({});
  const [errors, setErrors] = useState<TaxRateErrors>(NO_ERRORS);

  const all: readonly TaxRateRecord[] = rates.data ?? [];
  const stored =
    parsedId?.ok === true ? (all.find((rate) => rate.id === parsedId.value) ?? null) : null;
  const loadFailed = editing && (parsedId?.ok !== true || (rates.isSuccess && stored === null));
  const status: TaxRateEditorData['status'] = foldQueryStatus([rates]);

  const start = stored === null ? EMPTY_FORM : formFromRate(stored, all, marks);
  const form: TaxRateForm = { ...start, ...edits };
  const session = useEditorSession(onClose, isFormDirty(form, start));
  const toggleArchive = useTaxRateArchive(stored, session.run);
  const del = useTaxRateDelete(stored, session.run, toggleArchive);

  const save = () => {
    if (status !== 'ready' || session.submitting.current) return;
    const built = buildTaxRate(form, {
      rates: all,
      stored,
      newId: newRateId,
      now: deviceNow(),
      marks,
    });
    if (!built.ok) {
      setErrors(built.errors);
      return;
    }
    setErrors(NO_ERRORS);
    const { rate } = built;
    runSave(
      session,
      () => (stored === null ? create : update).mutateAsync(rate),
      saveFailedText(rate.name),
    );
  };

  return {
    title: editorTitle(editing),
    loadFailed,
    status,
    form,
    errors,
    defaultLocked: stored?.isArchived ?? false,
    ...manageRowActions(stored, toggleArchive, del),
    change: (patch) => {
      setEdits((current) => ({ ...current, ...patch }));
      // Editing a field clears its own error line.
      setErrors((current) => ({
        name: 'name' in patch ? null : current.name,
        label: 'label' in patch ? null : current.label,
        rate: 'rateText' in patch ? null : current.rate,
      }));
    },
    save,
    ...session.controls,
  };
}
