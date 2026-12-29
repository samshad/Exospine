import { CATEGORIES_TEXT } from '@/shared/lib/common-texts';
import { toggled } from '@/shared/lib/list-sets';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { cn } from 'cn';

import type { BudgetEditorData } from '../model/budget-editor-data';
import { categoryRows, NOTHING_PICKED_TEXT, SCOPE_MODES } from '../model/budget-scope';

/** One labelled checkbox row of a pick list. */
export function CheckRow({
  id,
  label,
  checked,
  indent = false,
  onToggle,
}: {
  id: string;
  label: string;
  checked: boolean;
  indent?: boolean;
  onToggle: () => void;
}) {
  return (
    <div className={cn('flex min-h-11 items-center gap-3', indent && 'pl-6')}>
      <input
        id={id}
        type="checkbox"
        className="size-5 accent-primary"
        checked={checked}
        onChange={onToggle}
      />
      <label htmlFor={id} className="min-w-0 flex-1 text-sm wrap-anywhere">
        {label}
      </label>
    </div>
  );
}

/** Which Categories count: All, Only selected, or All except, with the Category checklist. */
export function BudgetScopeFields({ data }: { data: BudgetEditorData }) {
  const { form, change } = data;
  if (form.kind === 'manual') return null;
  const rows = categoryRows(data.categories, form.side, form.categoryIds);
  return (
    <div className="space-y-2">
      <SegmentedControl
        label={CATEGORIES_TEXT}
        options={SCOPE_MODES}
        value={form.scopeMode}
        onChange={(scopeMode) => {
          change({ scopeMode });
        }}
      />
      {form.scopeMode !== 'all' && (
        <>
          {form.categoryIds.length === 0 && (
            <p className="text-sm text-muted-foreground">{NOTHING_PICKED_TEXT}</p>
          )}
          <div className="max-h-60 overflow-y-auto rounded-md border px-3">
            {rows.map(({ category, depth }) => (
              <CheckRow
                key={category.id}
                id={`budget-category-${category.id}`}
                label={category.name}
                checked={form.categoryIds.includes(category.id)}
                indent={depth === 1}
                onToggle={() => {
                  change({ categoryIds: toggled(form.categoryIds, category.id) });
                }}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
