import { CATEGORIES_TEXT, NO_SUBCATEGORY_TEXT } from '@/shared/lib/common-texts';
import { SUBCATEGORIES_TEXT } from '@/shared/lib/field-texts';
import { toggled } from '@/shared/lib/list-sets';
import {
  EXPENSE_TEXT,
  hiddenCategories,
  INCOME_TEXT,
  withoutHidden,
  type Category,
  type CategoryHelp,
  type CategoryId,
  type CategoryKind,
} from '@/domain';

import { CategorySearchField } from '../CategorySearchField';
import { categoriesFoundText } from '../category-search-texts';
import { useCategorySearch } from '../use-category-search';
import { useSearchText } from '../use-search-text';
import { ChoiceList, PanelSection } from './ChoiceList';
import {
  categoryOptions,
  mainCategories,
  searchedMains,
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

/** With more main Categories than this, the list can be searched. */
const LIST_WITHOUT_SEARCH = 12;

/**
 * The Categories choices. With `archivedGroup`, archived Categories and Subcategories are always
 * listed, last, under "Archived"; otherwise one shows only while picked. "Not these categories"
 * and "No subcategory" stay either way (D5). A long list of main Categories has a search; what is
 * typed narrows their check boxes only and is never part of the filter.
 */
export function CategoriesSection<D extends CategoryFields>({
  draft,
  onDraft,
  categories,
  help,
  archivedGroup = false,
}: SectionProps<D> & {
  categories: readonly Category[];
  help: CategoryHelp;
  archivedGroup?: boolean;
}) {
  const { text, setText, keep, stays } = useSearchText(draft.categoryIds);
  const hidden = hiddenCategories(categories, help, {
    keep: [...draft.categoryIds, ...draft.subcategoryIds],
    filter: true,
  });
  const listed = withoutHidden(categories, hidden);
  const mains = mainCategories(listed, draft.categoryIds, archivedGroup);
  const searchable = mains.length > LIST_WITHOUT_SEARCH;
  // Without the field, nothing typed earlier may narrow the list.
  const query = searchable ? text : '';
  const search = useCategorySearch(query, {
    categories,
    kind: null,
    level: 'main',
    hidden,
    notSureKind: null,
    hasNotSureRow: false,
    archived: archivedGroup,
  });
  const searching = query.trim() !== '';
  const { shown, found } = searchedMains(mains, search.matches, stays);
  const rows = searching ? shown : mains;
  const [only] = draft.categoryIds;
  const subs =
    draft.categoryIds.length === 1 && only !== undefined
      ? subcategoryOptionsOf(categories, only, draft.subcategoryIds, archivedGroup)
      : null;
  return (
    <PanelSection title={CATEGORIES_TEXT}>
      {searchable && (
        <div className="min-w-0 space-y-2">
          <CategorySearchField
            text={text}
            onText={setText}
            status={found > 0 ? categoriesFoundText(found) : search.status}
          />
        </div>
      )}
      {KIND_GROUPS.map(({ kind, title }) => {
        const group = rows.filter((c) => c.kind === kind);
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
                keep(id);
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
