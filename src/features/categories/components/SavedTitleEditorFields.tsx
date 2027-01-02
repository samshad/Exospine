import { CategorySearch } from '@/components/domain/CategorySearch';
import { SelectField } from '@/components/domain/SelectField';
import { Input } from '@/components/ui/input';
import { SelectGroup, SelectItem, SelectLabel } from '@/components/ui/select';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { type MatchMode, mainCategoryChoices, subcategoryChoices, withoutHidden } from '@/domain';
import { CHOOSE_CATEGORY_TEXT } from '@/domain/loans/loan-interest-text';
import { CATEGORY_TEXT, SUBCATEGORY_TEXT } from '@/shared/lib/common-texts';
import { backgroundOf } from '@/shared/lib/modal-route';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';

import type { SavedTitleEditorData } from '../model/saved-title-editor-data';
import { duplicateText, NO_SUBCATEGORY_TEXT } from '../model/saved-title-messages';

const LABEL = 'text-sm font-medium';
const NONE = '__none__';
const MODES = [
  { value: 'contains', label: 'Contains' },
  { value: 'exact', label: 'Exact' },
] as const;

/** The fields of the Saved Title editor: Title, Match, Category, Subcategory. */
export function SavedTitleEditorFields({ data }: { data: SavedTitleEditorData }) {
  const { form, change, errors, categories, hidden } = data;
  const background = backgroundOf(useLocation().state);
  const categoryField = useRef<HTMLDivElement>(null);
  const [focusRequest, setFocusRequest] = useState(0);
  // After the commit, so that the dropdown is read out with the picked Category.
  useEffect(() => {
    if (focusRequest > 0) {
      categoryField.current?.querySelector<HTMLElement>('[role="combobox"]')?.focus();
    }
  }, [focusRequest]);
  const shown = withoutHidden(categories, hidden);
  const chosenKind = categories.find((category) => category.id === form.categoryId)?.kind ?? null;
  const subs = subcategoryChoices(categories, form.categoryId, form.subcategoryId);
  const groups = [
    { label: 'Expense', items: mainCategoryChoices(shown, 'expense', form.categoryId) },
    { label: 'Income', items: mainCategoryChoices(shown, 'income', form.categoryId) },
  ].filter((group) => group.items.length > 0);
  const patternError = errors.duplicate === null ? errors.pattern : null;
  return (
    <div className="flex flex-col gap-4">
      <div className="space-y-1.5">
        <label htmlFor="saved-title-pattern" className={LABEL}>
          Title
        </label>
        <Input
          id="saved-title-pattern"
          maxLength={100}
          placeholder="e.g. Starbucks"
          value={form.pattern}
          aria-invalid={patternError === null && errors.duplicate === null ? undefined : true}
          aria-describedby="saved-title-pattern-error"
          onChange={(event) => {
            change({ pattern: event.target.value });
          }}
        />
        <div id="saved-title-pattern-error" className="text-sm text-destructive">
          {patternError}
          {errors.duplicate !== null && (
            <p>
              {duplicateText(errors.duplicate.pattern)}{' '}
              <Link
                to={`/settings/saved-titles/${errors.duplicate.id}`}
                replace
                state={background === null ? undefined : { background }}
                className="underline"
                onClick={data.followDuplicate}
              >
                Edit it
              </Link>
            </p>
          )}
        </div>
      </div>
      <div className="space-y-1.5">
        <span className={LABEL}>Match</span>
        <div>
          <SegmentedControl<MatchMode>
            label="Match"
            options={MODES}
            value={form.matchMode}
            onChange={(matchMode) => {
              change({ matchMode });
            }}
          />
        </div>
      </div>
      <CategorySearch
        categories={categories}
        kind={null}
        level="both"
        hidden={hidden}
        notSureKind={chosenKind}
        value={form.subcategoryId ?? form.categoryId}
        onPick={({ category, parent }) => {
          change({
            categoryId: parent?.id ?? category.id,
            subcategoryId: parent ? category.id : null,
          });
          setFocusRequest((count) => count + 1);
        }}
        whenEmpty={() => null}
      />
      <div ref={categoryField}>
        <SelectField
          label={CATEGORY_TEXT}
          placeholder={CHOOSE_CATEGORY_TEXT}
          value={form.categoryId ?? ''}
          error={errors.category ?? undefined}
          onValueChange={(id) => {
            const chosen = categories.find((category) => category.id === id);
            if (chosen) change({ categoryId: chosen.id, subcategoryId: null });
          }}
        >
          {groups.map((group) => (
            <SelectGroup key={group.label}>
              <SelectLabel>{group.label}</SelectLabel>
              {group.items.map((category) => (
                <SelectItem key={category.id} value={category.id}>
                  {category.name}
                </SelectItem>
              ))}
            </SelectGroup>
          ))}
        </SelectField>
      </div>
      <SelectField
        label={SUBCATEGORY_TEXT}
        placeholder={NO_SUBCATEGORY_TEXT}
        value={form.subcategoryId ?? NONE}
        error={errors.subcategory ?? undefined}
        onValueChange={(id) => {
          const chosen = subs.find((category) => category.id === id);
          change({ subcategoryId: chosen?.id ?? null });
        }}
      >
        <SelectItem value={NONE}>{NO_SUBCATEGORY_TEXT}</SelectItem>
        {subs.map((category) => (
          <SelectItem key={category.id} value={category.id}>
            {category.name}
          </SelectItem>
        ))}
      </SelectField>
    </div>
  );
}
