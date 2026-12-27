import { BookPicker } from '@/components/domain';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { BOOK_REFUSED_TEXT } from '@/domain';
import { useState } from 'react';

import { bulkMoveTitle } from '../model/bulk-move';
import type { BulkBookDialogData } from '../model/bulk-move-dialog';

/**
 * "Move to Book · N of M": starts on the first eligible row's Book (D14), then Move. When that Book
 * is archived it starts on none and says why; Move waits for a pick.
 */
export function BulkBookDialog({ data }: { data: BulkBookDialogData }) {
  const [bookId, setBookId] = useState(data.initialBookId);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) data.onCancel();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{bulkMoveTitle('book', data.eligible, data.selected)}</DialogTitle>
          <DialogDescription className="sr-only">
            Pick a Book for the selected entries.
          </DialogDescription>
        </DialogHeader>
        <BookPicker
          alwaysShown
          books={data.books}
          value={bookId}
          onChange={setBookId}
          {...(bookId === null ? { error: BOOK_REFUSED_TEXT } : {})}
        />
        {/* jscpd:ignore-start -- F7 pick-then-confirm shell (Leave) */}
        <DialogFooter>
          <Button type="button" variant="outline" disabled={data.saving} onClick={data.onCancel}>
            Cancel
          </Button>
          <Button
            type="button"
            disabled={data.saving || bookId === null}
            onClick={() => {
              if (bookId !== null) data.onMove(bookId);
            }}
          >
            Move
          </Button>
        </DialogFooter>
        {/* jscpd:ignore-end */}
      </DialogContent>
    </Dialog>
  );
}
