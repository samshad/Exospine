import { ArchivedRowItem } from '@/components/domain';
import { UNARCHIVE_TEXT } from '@/shared/lib/manage-row-texts';
import { modalState } from '@/shared/lib/modal-route';
import type { RowActions } from '@/shared/lib/row-actions';
import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router';

/** The name (opening the editor at `to`) and the status of an active row. */
export function ActiveItemBody({
  name,
  to,
  status,
}: {
  name: string;
  to: string;
  status: ReactNode;
}) {
  const location = useLocation();
  return (
    <div className="flex min-w-0 flex-1 basis-48 flex-wrap items-baseline justify-between gap-x-3">
      <Link to={to} state={modalState(location)} className="truncate font-medium hover:underline">
        {name}
      </Link>
      {status}
    </div>
  );
}

/** An archived row: the name (opening the editor), "Unarchive" (outlined) and the delete icon. */
export function ArchivedItemRow<Item extends { name: string }>({
  item,
  actions,
  to,
  deleteLabel,
  badge,
  deleteOff = false,
  below,
}: {
  item: Item;
  actions: RowActions<Item>;
  to: string;
  deleteLabel: string;
  /** A badge after the name (a Loan's "Settled"). */
  badge?: ReactNode;
  deleteOff?: boolean;
  /** Under the whole row. */
  below?: ReactNode;
}) {
  const location = useLocation();
  return (
    <ArchivedRowItem
      name={item.name}
      to={to}
      linkState={modalState(location)}
      badge={badge}
      deleteOff={deleteOff}
      below={below}
      unarchiveText={UNARCHIVE_TEXT}
      deleteLabel={deleteLabel}
      busy={actions.busy}
      onUnarchive={() => {
        actions.unarchive(item);
      }}
      onDelete={() => {
        actions.remove(item);
      }}
    />
  );
}
