import { UnsavedOrderGuard } from '@/components/domain';

import { ManageCategoriesView } from './components/ManageCategoriesView';
import { useManageCategories } from './hooks/use-manage-categories';

/**
 * Route container for `/settings/categories`. Behind a dialog (`background`) it
 * skips the guard: the router holds one blocker, and the dialog owns it.
 */
export function ManageCategoriesPage({ background = false }: { background?: boolean }) {
  const page = useManageCategories(background);
  return (
    <>
      <ManageCategoriesView page={page} />
      {!background && (
        <UnsavedOrderGuard
          shouldBlock={page.reorder.shouldBlock}
          saving={page.reorder.saving}
          message="Your new category order isn't saved. Press Done to save it."
        />
      )}
    </>
  );
}
