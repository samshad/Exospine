import {
  errorMessage,
  useCustomCurrencies,
  useCustomCurrencyUsage,
  useDeleteCustomCurrency,
  useSaveCustomCurrency,
  useSaveState,
} from '@/db';
import { createHeldSaves } from '@/shared/hooks/use-held-saves';
import { useKeptSave } from '@/shared/hooks/use-kept-save';
import { UncheckedSaveError } from '@/shared/lib/retrying-save';
import { guardEveryPress, guardSecondPress } from '@/shared/lib/second-press';
import { useEffect, useRef, useState } from 'react';

import { type CustomCurrencyItem, LOCKED_IN_USE_TEXT } from '../components/CustomCurrenciesSection';
import type { CustomCurrencyDraft } from '../components/CustomCurrencyDialog';

export interface CustomCurrencyFormState {
  /** True while anything on the page saves: `otherSaving`, or a Custom Currency write. */
  readonly isSaving: boolean;
  readonly customCurrencies: readonly CustomCurrencyItem[];
  readonly customCurrencyDialogOpen: boolean;
  readonly editingCustomCurrency: CustomCurrencyItem | null;
  readonly editingCurrencyInUse: boolean;
  readonly customCurrencyError: string | null;
  readonly customCurrencyFormVersion: number;
  readonly customCurrencyKept: boolean;
  readonly customCurrencyUnsavedCount: number;
  readonly customCurrencySaveError: string | null;
  readonly openAddCustomCurrency: () => void;
  readonly openEditCustomCurrency: (currency: CustomCurrencyItem) => void;
  readonly closeCustomCurrencyDialog: () => void;
  readonly onSaveCustomCurrency: (draft: CustomCurrencyDraft) => void;
  readonly onDeleteCustomCurrency: (id: string) => void;
}

/** The codes of the saves still on their way, also after the page that sent them is left. */
const heldCodes = createHeldSaves<string>();

/** The Custom Currency card and its dialog: what is open, and what the person is told. */
export function useCustomCurrencyForm(
  otherSaving: boolean,
  onSaved: () => void,
): CustomCurrencyFormState {
  const { data: customCurrencies = [] } = useCustomCurrencies();
  const { unsavedCount } = useSaveState();
  const deleteCustomCurrency = useDeleteCustomCurrency();
  const { kept, keep } = useKeptSave();

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<CustomCurrencyItem | null>(null);
  const [pageError, setPageError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [formVersion, setFormVersion] = useState(0);
  /** Which dialog is the open one: the number grows at each open and close. */
  const opening = useRef(0);
  const pressedIn = useRef(new WeakMap<CustomCurrencyDraft, number>());
  const lastPressedIn = useRef(0);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const show = (next: boolean, currency: CustomCurrencyItem | null) => {
    opening.current += 1;
    setOpen(next);
    setEditing(currency);
    setSaveError(null);
  };

  /** The write is saved: `stored` may still hold the old code and decimals of a used currency. */
  const landed = (draft: CustomCurrencyDraft, stored: CustomCurrencyItem, late: boolean) => {
    // The page was left: nothing closes here, so no press on the next page may be stopped.
    if (!mounted.current) return;
    const own = pressedIn.current.get(draft) === opening.current;
    if (stored.code !== draft.code || stored.exponent !== draft.exponent) {
      if (!own) {
        setPageError(LOCKED_IN_USE_TEXT);
        return;
      }
      setEditing(stored);
      setSaveError(null);
      setFormVersion((version) => version + 1);
      // A double press would save the stored values and close the dialog before the text is read.
      if (!late) guardSecondPress();
      return;
    }
    if (own) {
      show(false, null);
      // Closed by itself when late: nobody pressed just now.
      if (late) guardEveryPress();
      else guardSecondPress();
    }
    onSaved();
  };

  const saveCustomCurrency = useSaveCustomCurrency(
    (stored, draft) => {
      landed(draft, stored, true);
    },
    () => {
      if (lastPressedIn.current !== opening.current) return;
      setSaveError(new UncheckedSaveError(null).message);
    },
  );

  const editingUsageQuery = useCustomCurrencyUsage(open && editing !== null ? editing.code : null);
  const isSaving = otherSaving || saveCustomCurrency.isPending || deleteCustomCurrency.isPending;

  return {
    isSaving,
    customCurrencies,
    customCurrencyDialogOpen: open,
    editingCustomCurrency: editing,
    editingCurrencyInUse:
      editing !== null && (editingUsageQuery.isPending || (editingUsageQuery.data ?? 0) > 0),
    customCurrencyError: pageError,
    customCurrencyFormVersion: formVersion,
    customCurrencyKept: kept,
    customCurrencyUnsavedCount: unsavedCount,
    customCurrencySaveError: saveError,
    openAddCustomCurrency: () => {
      setPageError(null);
      show(true, null);
    },
    openEditCustomCurrency: (currency) => {
      setPageError(null);
      show(true, currency);
    },
    closeCustomCurrencyDialog: () => {
      show(false, null);
    },
    onSaveCustomCurrency: (draft) => {
      if (isSaving || kept) return;
      setPageError(null);
      setSaveError(null);
      const takesCode = draft.code !== editing?.code;
      // Held beside the code, so that an edit may still replace its own waiting one.
      const own = draft.id === undefined ? [] : [`${draft.id}:${draft.code}`];
      // Another save of the code would wait for ever: the first one takes it when it lands.
      if (takesCode && heldCodes.holdsAny([draft.code]) && !heldCodes.holdsAny(own)) {
        setSaveError('duplicate-code');
        return;
      }
      pressedIn.current.set(draft, opening.current);
      lastPressedIn.current = opening.current;
      const write = saveCustomCurrency.mutateAsync(draft);
      // An edit that keeps its code holds nothing: that code is in the list already.
      void (takesCode ? heldCodes.hold([draft.code, ...own], write) : write)
        .then((stored) => {
          landed(draft, stored, false);
        })
        .catch((error: unknown) => {
          if (!keep(error)) setSaveError(errorMessage(error));
        });
    },
    onDeleteCustomCurrency: (id) => {
      if (isSaving) return;
      setPageError(null);
      void deleteCustomCurrency
        .mutateAsync(id)
        .then(onSaved)
        .catch((error: unknown) => {
          setPageError(errorMessage(error));
        });
    },
  };
}
