import { ActiveRowActions, MoneyAmount, usePercentLabel } from '@/components/domain';
import type { ReactNode } from 'react';

import { COMPLETED_TEXT, goalEditPath } from '../model/goal-text';
import type { GoalRowActions, GoalRowStatus, ManageGoalItem } from '../model/manage-goals';
import { ActiveItemBody, ArchivedItemRow } from './ManageItemRow';

/** "<N>% of <target>", "Completed", or the target alone while Saved loads (story 12). */
function StatusText({ item, status }: { item: ManageGoalItem; status: GoalRowStatus }) {
  const label = usePercentLabel(status.kind === 'percent' ? status.ratio : null);
  const target = <MoneyAmount value={item.target} currency={item.currency} />;
  return (
    <span className="text-sm text-muted-foreground">
      {status.kind === 'completed' && COMPLETED_TEXT}
      {status.kind === 'percent' && (
        <>
          {label} of {target}
        </>
      )}
      {status.kind === 'target' && target}
    </span>
  );
}

/** The name (opening the editor) and the status of an active Goal row; `status` is the row's own read. */
export function ActiveGoalBody({ item, status }: { item: ManageGoalItem; status: GoalRowStatus }) {
  return (
    <ActiveItemBody
      name={item.name}
      to={goalEditPath(item.id)}
      status={<StatusText item={item} status={status} />}
    />
  );
}

/** The Archive and Delete icons of an active Goal row (story 14). */
export function ActiveGoalActions({
  item,
  actions,
  deleteOff,
}: {
  item: ManageGoalItem;
  actions: GoalRowActions;
  deleteOff: boolean;
}) {
  return (
    <ActiveRowActions
      item={item}
      actions={actions}
      deleteOff={deleteOff}
      archiveLabel="Archive goal"
      deleteLabel="Delete goal"
    />
  );
}

/** An archived Goal row: the name (opening the editor), "Unarchive" and the delete icon. */
export function ArchivedGoalItem({
  item,
  actions,
  deleteOff,
  below,
}: {
  item: ManageGoalItem;
  actions: GoalRowActions;
  deleteOff: boolean;
  below: ReactNode;
}) {
  return (
    <ArchivedItemRow
      item={item}
      actions={actions}
      deleteOff={deleteOff}
      below={below}
      to={goalEditPath(item.id)}
      deleteLabel="Delete goal"
    />
  );
}
