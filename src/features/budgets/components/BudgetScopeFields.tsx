import { SegmentedControl } from '@/components/ui/segmented-control';
import { type Category, type CategoryId, hiddenCategories, withoutHidden } from '@/domain';
import { CATEGORIES_TEXT } from '@/shared/lib/common-texts';
import { toggled, toggledInSet } from '@/shared/lib/list-sets';
import { cn } from 'cn';
import { useState } from 'react';

import type { BudgetEditorData } from '../model/budget-editor-data';
import {
  categoryGroups,
  categoryRows,
  NOTHING_PICKED_TEXT,
  SCOPE_MODES,
} from '../model/budget-scope';
import { isLongList, longList } from '../model/long-category-list';
import { SearchableList, ShowSubcategoriesButton } from './CategoryLimitRow';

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

const categoryCheckId = (id: CategoryId) => `budget-category-${id}`;

/** The checklist of one Side. A long one has a search, and its Subcategories start closed. */
function CategoryChecklist({
  data,
  ticked,
  onTick,
}: {
  data: BudgetEditorData;
  /** Every row ticked or unticked since the form opened. */
  ticked: ReadonlySet<CategoryId>;
  onTick: (id: CategoryId) => void;
}) {
  const { form, change, categories, scopeList } = data;
  const [opened, setOpened] = useState<ReadonlySet<CategoryId>>(new Set());
  const hidden = hiddenCategories(categories, scopeList.help, {
    keep: [...form.categoryIds, ...scopeList.openedPicks, ...scopeList.limited],
    filter: true,
  });
  const rows = categoryRows(withoutHidden(categories, hidden), form.side, form.categoryIds);
  const all = categoryGroups(rows);
  const long = isLongList(all);
  const picked = new Set([...form.categoryIds, ...ticked]);
  const stay = new Set([...picked, ...scopeList.limited, ...scopeList.spent]);
  const groupsFor = (found: ReadonlySet<CategoryId> | null) =>
    long
      ? longList(all, { stay, opened, found }, picked)
      : all.map((group) => ({ ...group, closed: 0 }));

  const row = (category: Category, indent: boolean) => (
    <CheckRow
      key={category.id}
      id={categoryCheckId(category.id)}
      label={category.name}
      checked={form.categoryIds.includes(category.id)}
      indent={indent}
      onToggle={() => {
        onTick(category.id);
        change({ categoryIds: toggled(form.categoryIds, category.id) });
      }}
    />
  );

  const box = (groups: ReturnType<typeof groupsFor>) =>
    groups.length > 0 && (
      <div className="max-h-60 overflow-y-auto rounded-md border px-3">
        {groups.flatMap(({ main, subs, closed }) => {
          const drawn = [row(main, false), ...subs.map((sub) => row(sub, true))];
          if (closed === 0) return drawn;
          const first = all
            .find((group) => group.main.id === main.id)
            ?.subs.find((sub) => !subs.includes(sub));
          return [
            ...drawn,
            <ShowSubcategoriesButton
              key={`show-${main.id}`}
              count={closed}
              onOpen={() => {
                setOpened((current) => toggledInSet(current, main.id));
              }}
              firstNew={() => first && document.getElementById(categoryCheckId(first.id))}
            />,
          ];
        })}
      </div>
    );

  return (
    <SearchableList long={long} categories={rows.map((row) => row.category)}>
      {(found) => box(groupsFor(found))}
    </SearchableList>
  );
}

/** Which Categories count: All, Only selected, or All except, with the Category checklist. */
export function BudgetScopeFields({ data }: { data: BudgetEditorData }) {
  const { form, change } = data;
  const [ticked, setTicked] = useState<ReadonlySet<CategoryId>>(new Set());
  if (form.kind === 'manual') return null;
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
          {data.scopeList.ready && (
            <CategoryChecklist
              data={data}
              ticked={ticked}
              onTick={(id) => {
                setTicked((current) => new Set(current).add(id));
              }}
            />
          )}
        </>
      )}
    </div>
  );
}
