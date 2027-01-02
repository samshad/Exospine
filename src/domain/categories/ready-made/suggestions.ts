import type { CategoryKind } from '../../entries/entry-facts';
import { nameKey } from '../../name-key';
import type { Category, CategoryId } from '../category';
import { BUSINESS_COSTS } from '../category-help';
import { findCategoryNameClash } from '../category-names';
import { READY_MADE, type ReadyMadeCategory, type ReadyMadeSubcategory } from './list';

/** One ready-made Category's standing against the person's live and archived Categories (R27–R30). */
export type SuggestedCategory =
  | {
      readonly status: 'new';
      readonly category: ReadyMadeCategory;
      readonly subs: readonly ReadyMadeSubcategory[];
    }
  | {
      readonly status: 'partly';
      readonly category: ReadyMadeCategory;
      readonly existing: Category;
      readonly missingSubs: readonly ReadyMadeSubcategory[];
    }
  | {
      readonly status: 'archived';
      readonly category: ReadyMadeCategory;
    }
  | {
      readonly status: 'name-taken';
      readonly category: ReadyMadeCategory;
      readonly otherKind: CategoryKind;
    };

export interface SuggestionsOptions {
  readonly hasBusinessBook: boolean;
}

export interface SuggestedCategoriesPick extends SuggestionsOptions {
  readonly categoryIds: readonly CategoryId[];
  readonly subcategoryIds: readonly CategoryId[];
  /** One random id for every ticked Subcategory, because its Category can turn out to be the person's own by the time of the write. */
  readonly customSubIds: Readonly<Record<string, CategoryId>>;
}

export interface PlannedSuggestedCategories {
  readonly categories: readonly Category[];
  readonly subcategories: readonly Category[];
}

function findExistingCategory(
  readyMade: ReadyMadeCategory,
  byId: ReadonlyMap<CategoryId, Category>,
  mainByNameAndKind: ReadonlyMap<string, Category>,
): Category | undefined {
  return (
    byId.get(readyMade.id) ?? mainByNameAndKind.get(`${readyMade.kind}:${nameKey(readyMade.name)}`)
  );
}

/**
 * Ready-made Categories not yet complete on this Device, in list order.
 * Business Costs is omitted unless `options.hasBusinessBook` is true (R30).
 */
export function suggestions(
  categories: readonly Category[],
  options: SuggestionsOptions,
): SuggestedCategory[] {
  const byId = new Map<CategoryId, Category>();
  const mainByNameAndKind = new Map<string, Category>();
  const subNamesByParent = new Map<CategoryId, Set<string>>();

  for (const category of categories) {
    byId.set(category.id, category);
    if (category.parentId === null) {
      const key = `${category.kind}:${nameKey(category.name)}`;
      const current = mainByNameAndKind.get(key);
      if (current === undefined || (current.isArchived && !category.isArchived)) {
        mainByNameAndKind.set(key, category);
      }
    } else {
      let names = subNamesByParent.get(category.parentId);
      if (names === undefined) {
        names = new Set<string>();
        subNamesByParent.set(category.parentId, names);
      }
      names.add(nameKey(category.name));
    }
  }

  const result: SuggestedCategory[] = [];
  for (const readyMade of READY_MADE) {
    if (!options.hasBusinessBook && readyMade.id === BUSINESS_COSTS) continue;

    const matched = findExistingCategory(readyMade, byId, mainByNameAndKind);
    if (matched !== undefined) {
      if (matched.isArchived) {
        result.push({ status: 'archived', category: readyMade });
        continue;
      }
      // A ready-made Category turned into a Subcategory cannot receive its own Subcategories.
      if (matched.parentId !== null) continue;

      const existingSubNames = subNamesByParent.get(matched.id);
      const missingSubs = readyMade.subs.filter(
        (sub) => !byId.has(sub.id) && !existingSubNames?.has(nameKey(sub.name)),
      );
      if (missingSubs.length === 0) continue;
      result.push({ status: 'partly', category: readyMade, existing: matched, missingSubs });
      continue;
    }

    const clash = findCategoryNameClash(
      { id: null, name: readyMade.name, parentId: null },
      categories,
    );
    if (clash !== null) {
      result.push({ status: 'name-taken', category: readyMade, otherKind: clash.kind });
      continue;
    }

    const subs = readyMade.subs.filter((sub) => !byId.has(sub.id));
    result.push({ status: 'new', category: readyMade, subs });
  }
  return result;
}

/**
 * Turns the person's picks into the exact Categories and Subcategories still missing right now.
 * A Subcategory gets its built-in id only under the built-in Category; under a person's own
 * Category it uses `customSubIds[sub.id]` so a first join never splits it from its Entries.
 */
export function planSuggestedCategories(
  categories: readonly Category[],
  pick: SuggestedCategoriesPick,
): PlannedSuggestedCategories {
  const items = suggestions(categories, { hasBusinessBook: pick.hasBusinessBook });
  const pickedCategories = new Set(pick.categoryIds);
  const pickedSubcategories = new Set(pick.subcategoryIds);

  const plannedCategories: Category[] = [];
  const plannedSubcategories: Category[] = [];

  for (const item of items) {
    if (item.status === 'new') {
      if (!pickedCategories.has(item.category.id)) continue;
      plannedCategories.push({
        id: item.category.id,
        name: item.category.name,
        kind: item.category.kind,
        parentId: null,
        colour: null,
        icon: item.category.icon,
        emoji: null,
        sortOrder: 0,
        isArchived: false,
      });
      for (const sub of item.subs) {
        if (!pickedSubcategories.has(sub.id)) continue;
        plannedSubcategories.push({
          id: sub.id,
          name: sub.name,
          kind: item.category.kind,
          parentId: item.category.id,
          colour: null,
          icon: null,
          emoji: null,
          sortOrder: 0,
          isArchived: false,
        });
      }
      continue;
    }

    if (item.status === 'partly') {
      const underBuiltIn = item.existing.id === item.category.id;
      for (const sub of item.missingSubs) {
        if (!pickedSubcategories.has(sub.id)) continue;
        const id = underBuiltIn ? sub.id : pick.customSubIds[sub.id];
        if (id === undefined) continue;
        plannedSubcategories.push({
          id,
          name: sub.name,
          kind: item.existing.kind,
          parentId: item.existing.id,
          colour: null,
          icon: null,
          emoji: null,
          sortOrder: 0,
          isArchived: false,
        });
      }
    }
  }

  return { categories: plannedCategories, subcategories: plannedSubcategories };
}
