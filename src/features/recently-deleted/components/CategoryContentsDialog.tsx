import type { DeletedRow } from '../model/deleted-groups';
import { ContentsDialogShell } from './ContentsDialogShell';

interface CategoryContentsDialogProps {
  row: DeletedRow;
  busy: boolean;
  onRestore: () => void;
  onCancel: () => void;
}

/** What a deleted Category holds: title = its name, one row per Subcategory and Saved Title (03 §2.7.6). */
export function CategoryContentsDialog({
  row,
  busy,
  onRestore,
  onCancel,
}: CategoryContentsDialogProps) {
  return (
    <ContentsDialogShell
      title={row.title}
      description="These come back with the category."
      busy={busy}
      onRestore={onRestore}
      onCancel={onCancel}
    >
      {row.contents.map((name, index) => (
        <li key={`${String(index)}-${name}`} className="min-w-0 px-3 py-2 break-words">
          {name}
        </li>
      ))}
    </ContentsDialogShell>
  );
}
