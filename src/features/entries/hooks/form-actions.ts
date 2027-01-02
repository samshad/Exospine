import {
  type Account,
  type AccountId,
  type Book,
  type BookId,
  type Category,
  type CategoryId,
  type CategoryKind,
  type Entry,
  type OriginalDateFields,
  type SavedTitle,
  withoutSignJoiner,
} from '@/domain';
import type { Dispatch, SetStateAction } from 'react';

import { deviceNowMinutes } from '@/shared/lib/device-clock';
import type { EntryForm, FormErrors } from '../model/entry-form';
import type { SectionCore } from '../model/sections/section-model';
import {
  withAccount,
  withBook,
  withCategory,
  withEditTime,
  withMode,
  withOriginalDate,
  withTitle,
} from '../model/entry-form-edits';

const FIELD_OF: Partial<Record<keyof EntryForm, keyof FormErrors>> = {
  amountText: 'amount',
  occurredOn: 'date',
  accountId: 'account',
  categoryId: 'category',
  bookId: 'book',
};

interface FormActionsInput {
  form: EntryForm;
  setEdits: Dispatch<SetStateAction<Partial<EntryForm>>>;
  setErrors: Dispatch<SetStateAction<FormErrors>>;
  categories: readonly Category[];
  accounts: readonly Account[];
  books: readonly Book[];
  viewedBook: Book | undefined;
  stored: Entry | null;
  copy: Entry | null;
  rules: readonly SavedTitle[];
  /** What "Use original date" puts back. */
  originalDate: OriginalDateFields;
  /** True while the form may not change: a list opened before that can still be picked from. */
  locked: () => boolean;
  /** Lets the sections follow a core change (the same change, so one render). */
  react: (before: SectionCore, after: SectionCore) => void;
}

/** The editor's field changes: each applies a model rule, then clears the errors it answers. */
export function createFormActions(input: FormActionsInput) {
  const {
    form,
    setEdits,
    setErrors,
    categories,
    accounts,
    books,
    viewedBook,
    stored,
    copy,
    rules,
    originalDate,
    locked,
    react,
  } = input;

  const clearErrors = (...fields: (keyof FormErrors)[]) => {
    setErrors((current) => {
      const next: FormErrors = {};
      for (const [field, text] of Object.entries(current)) {
        if (!fields.some((cleared) => cleared === field)) next[field as keyof FormErrors] = text;
      }
      return next;
    });
  };

  const change = (patch: Partial<EntryForm>) => {
    if (locked()) return;
    // A Subcategory or Category the person picks is theirs; title auto-fill leaves it alone.
    const picked = 'subcategoryId' in patch && !('categoryWasAutoFilled' in patch);
    const applied = { ...patch, ...(picked ? { categoryWasAutoFilled: false } : {}) };
    setEdits((current) => ({ ...current, ...applied }));
    react({ form: 'entry', core: form }, { form: 'entry', core: { ...form, ...applied } });
    clearErrors(
      ...(Object.keys(patch) as (keyof EntryForm)[]).flatMap((key) => FIELD_OF[key] ?? []),
    );
  };

  const changeMode = (mode: CategoryKind) => {
    const next = withMode(form, mode, categories);
    change({
      mode,
      categoryId: next.categoryId,
      subcategoryId: next.subcategoryId,
      categoryWasAutoFilled: next.categoryWasAutoFilled,
    });
    clearErrors('category');
  };

  const changeTitle = (text: string) => {
    const title = withoutSignJoiner(text);
    const next = withTitle(form, title, { rules, categories, isNew: stored === null });
    change({
      title,
      titleChanged: true,
      categoryId: next.categoryId,
      subcategoryId: next.subcategoryId,
      categoryWasAutoFilled: next.categoryWasAutoFilled,
    });
  };

  const changeAccount = (accountId: AccountId) => {
    const account = accounts.find((a) => a.id === accountId);
    const next = account
      ? withAccount(form, account, { accounts, books, viewedBook, stored, copy })
      : form;
    change({ accountId, bookId: next.bookId });
  };

  // A picked Subcategory is set even under the chosen Category; without one, that keeps its own.
  const changeCategory = (categoryId: CategoryId, subcategoryId: CategoryId | null = null) => {
    const kept = withCategory(form, { categoryId, subcategoryId }).subcategoryId;
    change({ categoryId, subcategoryId: subcategoryId ?? kept });
  };

  const changeBook = (bookId: BookId) => {
    change({ bookId, bookPickedByHand: withBook(form, bookId).bookPickedByHand });
  };

  const editTime = () => {
    change({ timeOfDay: withEditTime(form, deviceNowMinutes()).timeOfDay });
  };

  const restoreOriginalDate = () => {
    if (stored === null) return;
    const next = withOriginalDate(form, stored, originalDate);
    change({ occurredOn: next.occurredOn, timeOfDay: next.timeOfDay });
  };

  return {
    change,
    changeMode,
    changeTitle,
    changeAccount,
    changeCategory,
    changeBook,
    editTime,
    restoreOriginalDate,
  };
}
