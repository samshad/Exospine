import { CATEGORIES_TEXT, NO_SUBCATEGORY_TEXT } from '@/shared/lib/common-texts';
import { SUBCATEGORIES_TEXT } from '@/shared/lib/field-texts';
import { toggled } from '@/shared/lib/list-sets';
import {
  EXPENSE_TEXT,
  INCOME_TEXT,
  type Category,
  type CategoryId,
  type CategoryKind,
} from '@/domain';

import { ChoiceList, PanelSection } from './ChoiceList';
import {
  categoryOptions,
  mainCategories,
  subcategoryOptionsOf,
  withCategories,
  type CategoryFields,
} from './panel-draft';
import type { SectionProps } from './PanelSections';
import { SwitchRow } from './SwitchRow';

/** The Categories list is grouped by Kind: Expense, then Income. */
const KIND_GROUPS: readonly { kind: CategoryKind; title: string }[] = [
  { kind: 'expense', title: EXPENSE_TEXT },
  { kind: 'income', title: INCOME_TEXT },
];

/**
 * The Categories choices. With `archivedGroup`, archived Categories and Subcategories are always
 * listed, last, under "Archived"; otherwise one shows only while picked. "Not these categories"
 * and "No subcategory" stay either way (D5).
 */
export function CategoriesSection<D extends CategoryFields>({
  draft,
  onDraft,
  categories,
  archivedGroup = false,
}: SectionProps<D> & { categories: readonly Category[]; archivedGroup?: boolean }) {
  const mains = mainCategories(categories, draft.categoryIds, archivedGroup);
  const [only] = draft.categoryIds;
  const subs =
    draft.categoryIds.length === 1 && only !== undefined
      ? subcategoryOptionsOf(categories, only, draft.subcategoryIds, archivedGroup)
      : null;
  return (
    <PanelSection title={CATEGORIES_TEXT}>
      {KIND_GROUPS.map(({ kind, title }) => {
        const group = mains.filter((c) => c.kind === kind);
        if (group.length === 0) return null;
        return (
          <div key={kind} className="grid gap-1">
            <h4 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
              {title}
            </h4>
            <ChoiceList<CategoryId>
              legend={`${title} categories`}
              options={categoryOptions(group, archivedGroup)}
              selected={draft.categoryIds}
              onToggle={(id) => {
                onDraft(withCategories(draft, toggled(draft.categoryIds, id)));
              }}
            />
          </div>
        );
      })}
      <SwitchRow
        label="Not these categories"
        checked={draft.notTheseCategories}
        onChange={(checked) => {
          onDraft({ ...draft, notTheseCategories: checked });
        }}
      />
      {subs === null ? null : (
        <div className="grid gap-1 border-l-2 pl-3">
          <h4 className="text-sm font-medium">{SUBCATEGORIES_TEXT}</h4>
          <ChoiceList<CategoryId>
            legend={SUBCATEGORIES_TEXT}
            options={categoryOptions(subs, archivedGroup)}
            selected={draft.subcategoryIds}
            onToggle={(id) => {
              onDraft({ ...draft, subcategoryIds: toggled(draft.subcategoryIds, id) });
            }}
          />
          <SwitchRow
            label={NO_SUBCATEGORY_TEXT}
            checked={draft.noSubcategory}
            onChange={(checked) => {
              onDraft({ ...draft, noSubcategory: checked });
            }}
          />
        </div>
      )}
    </PanelSection>
  );
}
