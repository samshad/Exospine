import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

import type { AccountEditorData } from '../model/account-editor-data';

/** "You already have [name] in [CUR]. Add another?" */
export function DuplicateDialog({ duplicate }: { duplicate: AccountEditorData['duplicate'] }) {
  return (
    <Dialog
      open={duplicate.open}
      onOpenChange={(next) => {
        if (!next) duplicate.cancel();
      }}
    >
      <DialogContent showCloseButton={false} aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{duplicate.title}</DialogTitle>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={duplicate.cancel}>
            Cancel
          </Button>
          <Button type="button" onClick={duplicate.addAnyway}>
            Add anyway
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
