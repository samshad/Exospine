import { BookPicker, CategoryPicker } from '@/components/domain';
import { Switch } from '@/components/ui/switch';
import { subcategoryChoices } from '@/domain';
import type { ReactNode } from 'react';

import type { EntryEditorData } from '../model/entry-editor-data';
import { REFUND_NOTE_TEXT } from '../model/entry-messages';
import type { SectionSlot } from '../model/sections/section-model';
import { EditableGroup } from './EditableGroup';
import { SubcategoryChips } from './SubcategoryChips';

const LABEL = 'text-sm font-medium';

/** The extra fields of the Entry editor: Category, Subcategory, refund and Book. */
export function EntryExtraFields({
  data,
  slot,
}: {
  data: EntryEditorData;
  slot: (name: SectionSlot) => ReactNode;
}) {
  const { form, errors, change, view } = data;
  // Transfers and Balance Corrections have no Category and no refund (02 §4.4.3; 03 rows 4, 8):
  // their Mode row shows fixed text instead.
  const standardKind = view.modeText === null;
  const refundNoteShown = form.isRefund && form.mode === 'expense';
  return (
    <>
      {standardKind && (
        <>
          <EditableGroup view={view} field="category">
            <div data-field="category">
              <CategoryPicker
                categories={data.categories}
                kind={form.mode}
                value={form.categoryId}
                subcategoryId={form.subcategoryId}
                bookId={form.bookId}
                help={data.help}
                level="both"
                onChange={data.changeCategory}
                {...(errors.category === undefined ? {} : { error: errors.category })}
              />
            </div>
          </EditableGroup>
          <EditableGroup view={view} field="subcategory">
            <SubcategoryChips
              choices={subcategoryChoices(data.categories, form.categoryId, form.subcategoryId)}
              value={form.subcategoryId}
              onChange={(subcategoryId) => {
                change({ subcategoryId });
              }}
            />
          </EditableGroup>
          <EditableGroup view={view} field="refund">
            <div className="flex items-center gap-2">
              <Switch
                id="entry-refund"
                checked={form.isRefund}
                aria-describedby={refundNoteShown ? 'entry-refund-note' : undefined}
                onCheckedChange={(isRefund) => {
                  change({ isRefund });
                }}
              />
              <label htmlFor="entry-refund" className={LABEL}>
                This is a refund
              </label>
            </div>
            {refundNoteShown && (
              <p id="entry-refund-note" className="mt-1 text-sm text-muted-foreground">
                {REFUND_NOTE_TEXT}
              </p>
            )}
          </EditableGroup>
        </>
      )}
      <EditableGroup view={view} field="book">
        <div data-field="book">
          <BookPicker
            books={data.books}
            value={form.bookId}
            onChange={data.changeBook}
            {...(errors.book === undefined ? {} : { error: errors.book })}
          />
        </div>
      </EditableGroup>
      {slot('details')}
      {[errors.budget, errors.general].map(
        (text) =>
          text !== undefined && (
            <p key={text} className="text-sm text-destructive" role="alert">
              {text}
            </p>
          ),
      )}
    </>
  );
}
