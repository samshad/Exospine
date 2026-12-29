import { ColourSwatches, DeleteAction } from '@/components/domain';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { EXPENSE_TEXT, INCOME_TEXT, type CategoryKind } from '@/domain';
import { MAIN_CATEGORY_TEXT, SUBCATEGORY_TEXT } from '@/shared/lib/common-texts';

import type { CategoryEditorData } from '../model/category-editor-data';
import type { CategoryLevel } from '../model/category-form';
import { CategoryActionsMenu } from './CategoryActionsMenu';
import { IconPicker } from '@/components/domain/IconPicker';
import { SubcategoriesSection } from './SubcategoriesSection';

const LABEL = 'text-sm font-medium';

const LEVELS = [
  { value: 'main', label: MAIN_CATEGORY_TEXT },
  { value: 'sub', label: SUBCATEGORY_TEXT },
] as const;

const KINDS = [
  { value: 'expense', label: EXPENSE_TEXT },
  { value: 'income', label: INCOME_TEXT },
] as const;

/** The fields of the Category editor, top to bottom. */
export function CategoryEditorFields({ data }: { data: CategoryEditorData }) {
  const { form, change, nameError } = data;
  return (
    <div className="flex flex-col gap-4">
      {data.actions.visible && (
        <div className="flex flex-wrap justify-end gap-2">
          {data.remove.visible && (
            <DeleteAction
              variant="outline"
              size="sm"
              withIcon
              disabled={data.remove.busy}
              onDelete={data.remove.run}
            />
          )}
          <CategoryActionsMenu actions={data.actions} archive={data.archive} />
        </div>
      )}
      <div className="space-y-1.5">
        <span className={LABEL}>Choose icon</span>
        <IconPicker value={form.icon} onChoose={data.chooseIcon} />
      </div>
      <div className="space-y-1.5">
        <label htmlFor="category-name" className={LABEL}>
          Category name
        </label>
        <Input
          id="category-name"
          maxLength={100}
          placeholder="e.g. Groceries"
          value={form.name}
          aria-invalid={nameError === null ? undefined : true}
          aria-describedby={nameError === null ? undefined : 'category-name-error'}
          onChange={(event) => {
            change({ name: event.target.value, nameTouched: true });
          }}
        />
        {nameError !== null && (
          <p id="category-name-error" className="text-sm text-destructive">
            {nameError}
          </p>
        )}
      </div>
      {!data.levelHidden && (
        <div className="space-y-1.5">
          <span className={LABEL}>Level</span>
          <div>
            <SegmentedControl<CategoryLevel>
              label="Level"
              options={LEVELS}
              value={form.level}
              onChange={(level) => {
                change({ level });
              }}
            />
          </div>
        </div>
      )}
      {form.level === 'sub' && (
        <div className="space-y-1.5">
          <span className={LABEL}>Parent category</span>
          <Button
            type="button"
            variant="outline"
            className="h-auto min-h-9 w-full shrink justify-start py-1.5 text-left font-normal wrap-anywhere whitespace-normal"
            aria-label={`Parent category: ${data.parentName ?? 'Select a category'}`}
            onClick={data.openParentPicker}
          >
            {data.parentName ?? 'Select a category'}
          </Button>
        </div>
      )}
      <div className="space-y-1.5">
        <span className={LABEL}>Category kind</span>
        <div>
          <SegmentedControl<CategoryKind>
            label="Category kind"
            options={KINDS}
            value={form.kind}
            disabled={data.kindLocked}
            onChange={(kind) => {
              change({ kind });
            }}
          />
        </div>
      </div>
      <div className="space-y-1.5">
        <span className={LABEL}>Colour</span>
        <ColourSwatches
          value={form.colour}
          disabled={false}
          onChange={(colour) => {
            change({ colour });
          }}
        />
      </div>
      {data.subcategories.visible && (
        <SubcategoriesSection subcategories={data.subcategories} remove={data.remove} />
      )}
      {data.note !== null && <p className="text-sm text-muted-foreground">{data.note}</p>}
    </div>
  );
}
