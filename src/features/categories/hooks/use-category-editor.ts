import { useCategories, useSaveState } from '@/db';
import { type Category, parseCategoryId, subcategoriesOf } from '@/domain';
import { useWaitingSession } from '@/shared/hooks/use-waiting-session';
import { foldQueryStatus } from '@/shared/lib/load-status';
import { newId } from '@/shared/lib/new-id';
import { useState } from 'react';

import type { CategoryEditorData } from '../model/category-editor-data';
import {
  type CategoryForm,
  formFromCategory,
  formNote,
  initialNewForm,
  isFormDirty,
} from '../model/category-form';
import { suggestionFor } from '@/components/domain/icon-choices';
import { editorTitle, mergeActionLabel } from '../model/category-messages';
import { useCategoryArchive } from './use-category-archive';
import { useCategoryMerge } from './use-category-merge';
import { useCategoryDelete } from './use-category-delete';
import { useCategorySave } from './use-category-save';
import { useSubcategoryOrder } from './use-subcategory-order';

const bySortOrder = (a: Category, b: Category) => a.sortOrder - b.sortOrder;

/** Container for the Category editor: loads Categories, owns the form, saves, then closes. */
export function useCategoryEditor(
  onClose: () => void,
  editId?: string,
  parentId?: string,
): CategoryEditorData {
  const editing = editId !== undefined;
  const parsedId = editing ? parseCategoryId(editId) : null;
  const entryId = parsedId?.ok === true ? parsedId.value : null;
  const categories = useCategories();
  const [newCategoryId] = useState(() => newId());
  const [edits, setEdits] = useState<Partial<CategoryForm>>({});
  const [nameError, setNameError] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);

  const all: readonly Category[] = categories.data ?? [];
  const stored =
    entryId !== null ? (all.find((category) => category.id === entryId) ?? null) : null;
  const loadFailed =
    editing && (parsedId?.ok !== true || (categories.isSuccess && stored === null));
  const status: CategoryEditorData['status'] = foldQueryStatus([categories]);

  const openedFrom = parentId === undefined ? null : (all.find((c) => c.id === parentId) ?? null);
  const fromParent =
    !editing && openedFrom !== null && openedFrom.parentId === null && !openedFrom.isArchived;
  const start =
    stored === null ? initialNewForm(fromParent ? openedFrom : null) : formFromCategory(stored);
  const form: CategoryForm = { ...start, ...edits };
  const parent = form.level === 'sub' ? (all.find((c) => c.id === form.parentId) ?? null) : null;
  const mainStored = stored !== null && stored.parentId === null ? stored : null;
  const subs = useSubcategoryOrder(
    mainStored === null
      ? []
      : subcategoriesOf(mainStored.id, all)
          .filter((c) => !c.isArchived)
          .sort(bySortOrder),
  );
  const dirty = isFormDirty(form, start) || subs.dirty;
  const session = useWaitingSession(onClose, dirty, useSaveState().unsavedCount);
  const archive = useCategoryArchive(stored, all, session);
  const merge = useCategoryMerge(all);
  const remove = useCategoryDelete(stored, all, session, merge.start);
  const subcategoryOrder = subs.dirty ? subs.shown.map((c) => c.id) : null;
  const saveFlow = useCategorySave({
    entryId,
    editing,
    status,
    form,
    kindTouched: edits.kind !== undefined,
    stored,
    all,
    newCategoryId,
    subcategoryOrder,
    session,
    setNameError,
  });

  const change = (patch: Partial<CategoryForm>) => {
    setEdits((current) => ({
      ...current,
      ...patch,
      ...(patch.level === 'main' ? { parentId: null } : {}),
    }));
    if ('name' in patch || 'level' in patch || 'parentId' in patch) setNameError(null);
  };

  return {
    title: editorTitle(editing, form.level === 'sub'),
    editing,
    loadFailed,
    status,
    form,
    subcategories: {
      visible: mainStored !== null,
      canAdd: mainStored !== null && !mainStored.isArchived,
      parentId: mainStored?.id ?? null,
      items: subs.shown,
      moveTo: subs.moveTo,
    },
    levelHidden: editing || fromParent,
    kindLocked: form.level === 'sub',
    actions: {
      visible: stored !== null,
      canMakeMain: form.level === 'sub',
      canMakeSub: form.level === 'main',
      subDisabled: stored !== null && subcategoriesOf(stored.id, all).length > 0,
      makeMain: () => {
        change({ level: 'main', kind: stored?.kind ?? form.kind });
      },
      makeSub: () => {
        setPickerOpen(true);
      },
      mergeLabel: stored === null ? '' : mergeActionLabel(stored),
      merge: () => {
        if (stored !== null) merge.start(stored, session.run);
      },
    },
    merge: merge.data,
    archive,
    remove,
    kindSwitch: saveFlow.kindSwitch,
    parentName: parent?.name ?? null,
    parentChoices: all.filter((c) => c.parentId === null && !c.isArchived && c.id !== stored?.id),
    parentPickerOpen: pickerOpen,
    note: formNote(form),
    nameError,
    change,
    chooseIcon: (name) => {
      if (form.icon === name) {
        change({ icon: null });
        return;
      }
      const suggestion = suggestionFor(name);
      const fill =
        suggestion !== null && (!form.nameTouched || form.name.trim() === '')
          ? { name: suggestion }
          : {};
      change({ icon: name, ...fill });
    },
    openParentPicker: () => {
      setPickerOpen(true);
    },
    closeParentPicker: () => {
      setPickerOpen(false);
    },
    pickParent: (id) => {
      const picked = all.find((c) => c.id === id);
      if (picked) change({ level: 'sub', parentId: picked.id, kind: picked.kind });
      setPickerOpen(false);
    },
    save: saveFlow.save,
    // Only a new Category waits for its kept save; an edit can be saved again meanwhile.
    ...(editing ? session.controls : session.shown),
  };
}
