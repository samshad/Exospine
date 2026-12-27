import { OwnPressButton } from '@/components/domain/SteadyButton';

import { type DeletedGroup, groupHeaderText } from '../model/deleted-groups';
import { DeletedItemRow } from './DeletedItemRow';

interface DeletedGroupSectionProps {
  group: DeletedGroup;
  busy: boolean;
  onRestore: (itemId: string) => void;
  onRestoreAll: () => void;
  onDeleteForever: (itemId: string) => void;
  onOpenContents: (itemId: string) => void;
}

/** Items deleted in one action; two or more get a header and "Restore all". */
export function DeletedGroupSection({
  group,
  busy,
  onRestore,
  onRestoreAll,
  onDeleteForever,
  onOpenContents,
}: DeletedGroupSectionProps) {
  const together = group.items.length >= 2;
  return (
    <section className="flex flex-col gap-2">
      {together && (
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-medium text-muted-foreground">
            {groupHeaderText(group.items.length)}
          </h2>
          <OwnPressButton variant="outline" size="sm" disabled={busy} onClick={onRestoreAll}>
            Restore all
          </OwnPressButton>
        </div>
      )}
      <ul className="divide-y divide-border rounded-lg border border-border">
        {group.items.map((row) => (
          <DeletedItemRow
            key={row.id}
            row={row}
            busy={busy}
            onRestore={() => {
              onRestore(row.id);
            }}
            onDeleteForever={() => {
              onDeleteForever(row.id);
            }}
            onOpenContents={() => {
              onOpenContents(row.id);
            }}
          />
        ))}
      </ul>
    </section>
  );
}
