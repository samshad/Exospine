import { Button } from '@/components/ui/button';
import type { ReactNode } from 'react';
import { Link } from 'react-router';

import { DeleteIconButton } from './RowIconButtons';

/**
 * An archived Manage row: the name as a link, an optional `badge`, any `leading` actions, the outlined un-archive
 * button (`unarchiveText`: "Unarchive", "Restore") and the delete icon.
 */
export function ArchivedRowItem({
  name,
  to,
  linkState,
  badge,
  leading,
  unarchiveText,
  deleteLabel,
  busy,
  onUnarchive,
  onDelete,
  deleteOff = false,
  below,
}: {
  name: string;
  to: string;
  /** The router state of the name link, e.g. `modalState(location)` for an editor dialog. */
  linkState?: unknown;
  /** A badge after the name, e.g. a Loan's "Settled". */
  badge?: ReactNode;
  /** Actions before the un-archive button, e.g. an "Edit" link button. */
  leading?: ReactNode;
  unarchiveText: string;
  deleteLabel: string;
  busy: boolean;
  onUnarchive: () => void;
  onDelete: () => void;
  deleteOff?: boolean;
  /** Under the whole row; it takes the full width itself (`basis-full`). */
  below?: ReactNode;
}) {
  return (
    <li className="flex flex-wrap items-center gap-3 rounded-lg border p-3">
      <Link
        to={to}
        state={linkState}
        className="min-w-0 flex-1 basis-40 truncate font-medium hover:underline"
      >
        {name}
      </Link>
      {badge}
      <div className="ml-auto flex items-center gap-1">
        {leading}
        <Button type="button" variant="outline" disabled={busy} onClick={onUnarchive}>
          {unarchiveText}
        </Button>
        <DeleteIconButton label={deleteLabel} busy={busy} off={deleteOff} onClick={onDelete} />
      </div>
      {below}
    </li>
  );
}
