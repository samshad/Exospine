import { DeleteAction } from '@/components/domain';
import { Button } from '@/components/ui/button';
import { ARCHIVE_TEXT, RESTORE_ARCHIVED_TEXT } from '@/shared/lib/manage-row-texts';
import type { ReactNode } from 'react';

/** Delete, Archive or Restore and any `extra` action; they wrap to a second line when narrow. */
export function EditorTopActions({
  saving,
  onDelete,
  archived,
  canToggle = true,
  onArchiveToggle,
  extra,
}: {
  /** A write is in flight: every action waits. */
  saving: boolean;
  onDelete: () => void;
  archived: boolean;
  /** False leaves Archive out. */
  canToggle?: boolean;
  onArchiveToggle: () => void;
  extra?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      <DeleteAction variant="outline" disabled={saving} onDelete={onDelete} />
      {canToggle && (
        <ArchiveToggleButton
          saving={saving}
          archived={archived}
          onArchiveToggle={onArchiveToggle}
        />
      )}
      {extra}
    </div>
  );
}

/** "Archive", or "Restore" on an archived item. */
export function ArchiveToggleButton({
  saving,
  archived,
  onArchiveToggle,
}: {
  saving: boolean;
  archived: boolean;
  onArchiveToggle: () => void;
}) {
  return (
    <Button type="button" variant="outline" disabled={saving} onClick={onArchiveToggle}>
      {archived ? RESTORE_ARCHIVED_TEXT : ARCHIVE_TEXT}
    </Button>
  );
}
