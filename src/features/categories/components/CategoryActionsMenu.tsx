import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { EllipsisIcon } from 'lucide-react';

import type { CategoryEditorData } from '../model/category-editor-data';

/** The "Actions" menu of a saved Category: level moves (the form changes; Save applies them) and Archive / Unarchive (at once). */
export function CategoryActionsMenu({
  actions,
  archive,
}: {
  actions: CategoryEditorData['actions'];
  archive: CategoryEditorData['archive'];
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" size="sm">
          <EllipsisIcon aria-hidden="true" />
          Actions
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {actions.canMakeMain && (
          <DropdownMenuItem onSelect={actions.makeMain}>Make Main Category</DropdownMenuItem>
        )}
        {actions.canMakeSub && (
          <DropdownMenuItem disabled={actions.subDisabled} onSelect={actions.makeSub}>
            Make Subcategory
          </DropdownMenuItem>
        )}
        <DropdownMenuItem disabled={archive.busy} onSelect={actions.merge}>
          {actions.mergeLabel}
        </DropdownMenuItem>
        {archive.isArchived ? (
          <DropdownMenuItem disabled={archive.busy} onSelect={archive.unarchive}>
            Unarchive
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem disabled={archive.busy} onSelect={archive.archive}>
            Archive
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
