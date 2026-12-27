import type { BookScope } from '@/domain';

import { CloseAccountDialog } from './CloseAccountDialog';
import { AccountsPageView } from './components/AccountsPageView';
import { useAccountsPage } from './hooks/use-accounts-page';

/** Route-level page: calls the Container hook and hands its result to the View. */
export function AccountsPage({ scope }: { scope: BookScope }) {
  const page = useAccountsPage(scope);
  return (
    <AccountsPageView
      page={page}
      dialogs={
        <CloseAccountDialog
          account={page.closing?.account ?? null}
          balance={page.closing?.balance ?? 0}
          onClose={page.onCloseAccountDone}
        />
      }
    />
  );
}
