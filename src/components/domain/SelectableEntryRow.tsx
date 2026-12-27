import type { ListRow, Selection } from '@/domain';
import type { ComponentProps } from 'react';

import { EntryRow } from './EntryRow';

/**
 * An Entries-list row with its checkbox: a tap toggles the row while a selection exists (03),
 * otherwise `onOpen` runs.
 */
export function SelectableEntryRow({
  row,
  selection,
  onOpen,
  ...rest
}: Omit<ComponentProps<typeof EntryRow>, 'selectable' | 'selected' | 'onToggle' | 'onOpen'> & {
  row: ListRow;
  selection: Selection;
  onOpen: () => void;
}) {
  return (
    <EntryRow
      {...rest}
      selectable
      selected={selection.isSelected(row)}
      onToggle={(shift) => {
        selection.toggle(row, shift);
      }}
      onOpen={() => {
        if (selection.active) selection.toggle(row, false);
        else onOpen();
      }}
    />
  );
}
