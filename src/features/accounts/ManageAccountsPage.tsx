import { UnsavedOrderGuard } from '@/components/domain';

import { ManageAccountsView } from './components/ManageAccountsView';
import { useManageAccounts } from './hooks/use-manage-accounts';

/**
 * Route container for `/accounts/manage`. Behind a dialog (`background`) it
 * skips the guard: the router holds one blocker, and the dialog owns it.
 */
export function ManageAccountsPage({ background = false }: { background?: boolean }) {
  const page = useManageAccounts(background);
  return (
    <>
      <ManageAccountsView page={page} />
      {!background && (
        <UnsavedOrderGuard
          shouldBlock={page.shouldBlock}
          saving={page.saving}
          message="Your new account order isn't saved. Press Done to save it."
        />
      )}
    </>
  );
}
