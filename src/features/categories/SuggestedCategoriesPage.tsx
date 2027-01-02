import { SuggestedCategoriesView } from './components/SuggestedCategoriesView';
import { useSuggestedCategories } from './hooks/use-suggested-categories';

/** Route container for `/settings/categories/suggested`. */
export function SuggestedCategoriesPage() {
  const page = useSuggestedCategories();
  return <SuggestedCategoriesView page={page} />;
}
