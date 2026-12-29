import { KeptLine } from '@/components/domain/KeptLine';
import { SteadyButton } from '@/components/domain/SteadyButton';
import { Button } from '@/components/ui/button';
import { modalState } from '@/shared/lib/modal-route';
import { newTransferPath } from '@/shared/lib/new-entry-address';
import { accountYearLedgerPath } from '@/shared/lib/report-paths';
import { Link, useLocation } from 'react-router';

import type { AccountDetailsData } from '../model/account-details-data';
import { ACCOUNT_INFO_TEXT, EDIT_ACCOUNT_TEXT } from '../model/account-messages';

/** The action row: Edit, Year ledger, Correct balance, Transfer and Close. */
export function AccountActions({ data }: { data: AccountDetailsData }) {
  const location = useLocation();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button asChild variant="outline">
        <Link to={`/accounts/${data.id}/edit`} state={modalState(location)}>
          {data.isClosed ? ACCOUNT_INFO_TEXT : EDIT_ACCOUNT_TEXT}
        </Link>
      </Button>
      <Button asChild variant="outline">
        <Link to={accountYearLedgerPath(data.id)}>Year ledger</Link>
      </Button>
      {!data.isClosed && (
        <>
          <Button type="button" variant="outline" onClick={data.onCorrect}>
            Correct balance
          </Button>
          <Button asChild variant="outline">
            <Link to={newTransferPath(data.id)} state={modalState(location)}>
              Transfer
            </Link>
          </Button>
        </>
      )}
      {!data.isClosed && !data.isDefault && (
        <>
          {data.canClose && (
            <Button type="button" variant="outline" onClick={data.onCloseAccount}>
              Close
            </Button>
          )}
          <Button type="button" variant="outline" onClick={data.onOpenMerge}>
            Merge into…
          </Button>
          {data.usage !== null &&
            (data.canDelete ? (
              <>
                <SteadyButton
                  variant="outline"
                  off={data.deleteHeld}
                  disabled={data.deleting}
                  onClick={data.onDelete}
                >
                  Delete
                </SteadyButton>
                <KeptLine {...data.deleteWait} />
              </>
            ) : (
              <Button type="button" variant="outline" onClick={data.onOpenCantDelete}>
                Why can&apos;t I delete?
              </Button>
            ))}
        </>
      )}
      {data.isDefault && !data.isClosed && (
        <p className="text-sm wrap-anywhere text-muted-foreground">
          {data.name} is your built-in account and can&apos;t be closed or deleted.
        </p>
      )}
    </div>
  );
}
