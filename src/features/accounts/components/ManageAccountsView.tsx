import { ReorderList } from '@/components/domain';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { modalState } from '@/shared/lib/modal-route';
import { Link, useLocation } from 'react-router';

import type { ManageAccountsData } from '../model/manage-accounts-data';

/** Manage & Reorder: one row per Account, arranged by dragging or with the buttons. */
export function ManageAccountsView({ page }: { page: ManageAccountsData }) {
  const location = useLocation();
  return (
    <section className="flex flex-col gap-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-[28px] leading-tight font-semibold">Manage accounts</h1>
          <p className="text-sm text-muted-foreground">
            Drag an account, or use Move up and Move down, then press Done.
          </p>
        </div>
        <div className="flex gap-2">
          <Button asChild variant="outline">
            <Link to="/accounts/new" state={modalState(location)}>
              Add Account
            </Link>
          </Button>
          <Button
            type="button"
            disabled={page.status !== 'ready' || page.saving}
            onClick={page.onDone}
          >
            Done
          </Button>
        </div>
      </header>
      {page.status === 'ready' && (
        <ReorderList
          items={page.accounts}
          handleLabel={(name) => `Reorder ${name}`}
          onMoveTo={page.onMoveTo}
          renderRow={(account) => (
            <>
              <h2 className="font-medium">{account.name}</h2>
              <Badge variant="outline">{account.currency}</Badge>
              {account.isClosed && <Badge variant="secondary">Closed · Read-only</Badge>}
            </>
          )}
          renderActions={(account) => (
            <Button asChild variant="outline" size="sm">
              <Link to={`/accounts/${account.id}/edit`} state={modalState(location)}>
                Edit
              </Link>
            </Button>
          )}
        />
      )}
    </section>
  );
}
