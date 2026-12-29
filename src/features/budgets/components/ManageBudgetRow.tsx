import { ActiveRowActions, ArchivedRowItem, ROW_ICON_TOUCH, RowIconTip } from '@/components/domain';
import { Button } from '@/components/ui/button';
import { RESTORE_ARCHIVED_TEXT } from '@/shared/lib/manage-row-texts';
import { modalState } from '@/shared/lib/modal-route';
import { PencilIcon } from 'lucide-react';
import { Link, useLocation } from 'react-router';

import { budgetEditPath, budgetPath, EDIT_BUDGET_TEXT } from '../model/budget-text';
import type { BudgetRowActions, ManageBudgetItem } from '../model/manage-budgets';
import { RowMeterBody, RowStatus } from './BudgetRowBody';

function EditIcon({ item }: { item: ManageBudgetItem }) {
  const location = useLocation();
  return (
    <RowIconTip label={EDIT_BUDGET_TEXT}>
      <Button asChild variant="ghost" size="icon" className={ROW_ICON_TOUCH}>
        <Link
          to={budgetEditPath(item.id)}
          state={modalState(location)}
          aria-label={EDIT_BUDGET_TEXT}
        >
          <PencilIcon aria-hidden="true" />
        </Link>
      </Button>
    </RowIconTip>
  );
}

/** The name (opening the detail), scope text, status, meter and amount line of an active row. */
export function ActiveBudgetBody({ item }: { item: ManageBudgetItem }) {
  return (
    <div className="flex min-w-0 flex-1 basis-48 flex-col gap-1">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <Link to={budgetPath(item.id)} className="truncate font-medium hover:underline">
          {item.name}
        </Link>
        <RowStatus row={item.row} />
      </div>
      <span className="text-sm text-muted-foreground">{item.scope}</span>
      <RowMeterBody row={item.row} />
    </div>
  );
}

/** The Edit, Archive and Delete icons of an active row (story 11). */
export function ActiveBudgetActions({
  item,
  actions,
}: {
  item: ManageBudgetItem;
  actions: BudgetRowActions;
}) {
  return (
    <ActiveRowActions
      item={item}
      actions={actions}
      leading={<EditIcon item={item} />}
      archiveLabel="Archive budget"
      deleteLabel="Delete budget"
    />
  );
}

/** An archived row: the name, "Edit", "Restore" (outlined) and the delete icon (story 12). */
export function ArchivedBudgetItem({
  item,
  actions,
}: {
  item: ManageBudgetItem;
  actions: BudgetRowActions;
}) {
  const location = useLocation();
  return (
    <ArchivedRowItem
      name={item.name}
      to={budgetPath(item.id)}
      leading={
        <Button asChild variant="outline">
          <Link to={budgetEditPath(item.id)} state={modalState(location)}>
            Edit
          </Link>
        </Button>
      }
      unarchiveText={RESTORE_ARCHIVED_TEXT}
      deleteLabel="Delete budget"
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
