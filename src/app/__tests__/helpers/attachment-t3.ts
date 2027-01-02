/** What the tests of adding files ask of the section "Attachments" and of the Device. */
import { within } from '@testing-library/react';

import { attachmentsOn } from '../../../db/__tests__/helpers/sync-attachments';
import type { Device } from '../../../db/__tests__/helpers/sync-devices';
import { section } from './attachment-section';

/** For each row of the list, in its order, which of `names` stands in it. */
export const listedOf = (names: readonly string[]) =>
  within(section())
    .queryAllByRole('listitem')
    .map((item) => names.find((name) => within(item).queryByText(name) !== null));

/** The names of the stored rows of `entryId`, oldest first. */
export async function storedNames(device: Device, entryId: string) {
  const rows = await attachmentsOn(device);
  return rows
    .filter((row) => String(row.entry_id) === entryId)
    .sort((a, b) => Number(a.created_at) - Number(b.created_at))
    .map((row) => String(row.file_name));
}

/** The file field of "File", or of "Photo" with `capture`; there once "Add attachment" is pressed. */
export function fileField(how: 'File' | 'Photo') {
  const fields = [...section().querySelectorAll<HTMLInputElement>('input[type="file"]')];
  const field = fields.find((each) => each.hasAttribute('capture') === (how === 'Photo'));
  if (!field) throw new Error(`no file field for "${how}" (test)`);
  return field;
}
