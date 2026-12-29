import { ArchiveInsteadDialog, ColourSwatches, DeleteAction } from '@/components/domain';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ARCHIVE_TEXT, UNARCHIVE_TEXT } from '@/shared/lib/manage-row-texts';

import type { BookEditorData } from '../model/book-editor-data';

const LABEL = 'text-sm font-medium';

/** The fields of the Book editor: Name, Colour, then Archive / Unarchive on a saved Book. */
export function BookEditorFields({ data }: { data: BookEditorData }) {
  const { form, change, nameError } = data;
  const pickColour = (colour: number | null) => {
    change({ colour });
  };
  return (
    <div className="flex flex-col gap-4">
      <div className="space-y-1.5">
        <label htmlFor="book-name" className={LABEL}>
          Name
        </label>
        <Input
          id="book-name"
          maxLength={100}
          value={form.name}
          aria-invalid={nameError === null ? undefined : true}
          aria-describedby={nameError === null ? undefined : 'book-name-error'}
          onChange={(event) => {
            change({ name: event.target.value });
          }}
        />
        {nameError !== null && (
          <p id="book-name-error" className="text-sm text-destructive">
            {nameError}
          </p>
        )}
      </div>
      <div className="space-y-1.5">
        <span className={LABEL}>Colour</span>
        <ColourSwatches value={form.colour} disabled={false} onChange={pickColour} />
      </div>
      {data.archive.visible && (
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" disabled={data.saving} onClick={data.archive.run}>
            {data.archive.isArchived ? UNARCHIVE_TEXT : ARCHIVE_TEXT}
          </Button>
          {data.remove.visible && (
            <DeleteAction variant="outline" disabled={data.saving} onDelete={data.remove.run} />
          )}
        </div>
      )}
      <ArchiveInsteadDialog dialog={data.cantDelete} busy={data.saving} />
    </div>
  );
}
