import { useDeviceToday } from '@/components/domain';
import {
  useCategories,
  useCategoryHelp,
  useCreateSavedTitle,
  useDeleteSavedTitle,
  useSavedTitles,
  useUpdateSavedTitle,
} from '@/db';
import { hiddenCategories, parseSavedTitleId, type SavedTitle } from '@/domain';
import { useEditorSession } from '@/shared/hooks/use-editor-session';
import { deviceNow } from '@/shared/lib/device-clock';
import { foldQueryStatus } from '@/shared/lib/load-status';
import { toastIfNotKept } from '@/shared/lib/retrying-save';
import { newId } from '@/shared/lib/new-id';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';

import type { SavedTitleEditorData } from '../model/saved-title-editor-data';
import {
  buildSavedTitle,
  EMPTY_FORM,
  formFromSavedTitle,
  isFormDirty,
  NO_ERRORS,
  type SavedTitleForm,
} from '../model/saved-title-form';
import {
  DELETE_FAILED_TEXT,
  DELETED_TEXT,
  editorHeading,
  saveFailedText,
  SAVED_TEXT,
} from '../model/saved-title-messages';

/** Container for the Saved Title editor: loads the rules, owns the form, saves, then closes. */
export function useSavedTitleEditor(onClose: () => void, editId?: string): SavedTitleEditorData {
  // jscpd:ignore-start -- Editor form state, like the Book editor (#219: toast texts and form logic stay in each editor)
  const editing = editId !== undefined;
  const parsedId = editing ? parseSavedTitleId(editId) : null;
  const titles = useSavedTitles();
  const categories = useCategories();
  const helpRead = useCategoryHelp(useDeviceToday());
  const create = useCreateSavedTitle();
  const update = useUpdateSavedTitle();
  const del = useDeleteSavedTitle();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [newTitleId] = useState(() => parseSavedTitleId(newId()));
  const [edits, setEdits] = useState<Partial<SavedTitleForm>>({});
  const [errors, setErrors] = useState(NO_ERRORS);

  const rules: readonly SavedTitle[] = titles.data ?? [];
  const stored =
    parsedId?.ok === true ? (rules.find((rule) => rule.id === parsedId.value) ?? null) : null;
  const loadFailed = editing && (parsedId?.ok !== true || (titles.isSuccess && stored === null));
  const status: SavedTitleEditorData['status'] = foldQueryStatus([
    titles,
    categories,
    { isError: false, isSuccess: helpRead.ready },
  ]);

  const start = stored === null ? EMPTY_FORM : formFromSavedTitle(stored);
  const form: SavedTitleForm = { ...start, ...edits };
  const session = useEditorSession(onClose, isFormDirty(form, start));
  // jscpd:ignore-end
  const { saved: savedRef } = session;

  const hidden = useMemo(() => {
    const keep = [
      stored?.categoryId,
      stored?.subcategoryId,
      form.categoryId,
      form.subcategoryId,
    ].filter((id) => id !== null && id !== undefined);
    return hiddenCategories(categories.data ?? [], helpRead.help, { keep, filter: false });
  }, [categories.data, helpRead.help, stored, form.categoryId, form.subcategoryId]);

  const save = () => {
    if (status !== 'ready' || session.submitting.current || !newTitleId.ok) return;
    const built = buildSavedTitle(form, {
      rules,
      categories: categories.data ?? [],
      stored,
      newId: newTitleId.value,
      now: deviceNow(),
    });
    if (!built.ok) {
      setErrors(built.errors);
      return;
    }
    // jscpd:ignore-start -- Editor texts stay per editor (#219: toast texts and form logic stay in each editor)
    setErrors(NO_ERRORS);
    const { title } = built;
    session.run(
      () => (stored === null ? create : update).mutateAsync(title),
      () => {
        toast(SAVED_TEXT);
      },
      (error) => {
        toastIfNotKept(error, saveFailedText(title.pattern));
      },
    );
    // jscpd:ignore-end
  };

  const remove = () => {
    if (stored === null) return;
    session.run(
      () => del.mutateAsync(stored.id),
      () => {
        setConfirmOpen(false);
        toast(DELETED_TEXT);
      },
      (error) => {
        setConfirmOpen(false);
        toastIfNotKept(error, DELETE_FAILED_TEXT);
      },
    );
  };

  return {
    title: editorHeading(editing),
    loadFailed,
    status,
    form,
    errors,
    categories: categories.data ?? [],
    hidden,
    change: (patch) => {
      setEdits((current) => ({ ...current, ...patch }));
      setErrors((current) => ({
        pattern: 'pattern' in patch ? null : current.pattern,
        category: 'categoryId' in patch ? null : current.category,
        subcategory: 'categoryId' in patch || 'subcategoryId' in patch ? null : current.subcategory,
        duplicate: 'pattern' in patch ? null : current.duplicate,
      }));
    },
    save,
    remove: {
      visible: stored !== null,
      confirmOpen,
      busy: session.controls.saving,
      open: () => {
        if (!session.controls.saving) setConfirmOpen(true);
      },
      closeConfirm: () => {
        if (!session.controls.saving) setConfirmOpen(false);
      },
      run: remove,
    },
    followDuplicate: () => {
      savedRef.current = true;
    },
    ...session.controls,
  };
}
