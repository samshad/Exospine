import type { BookScope } from '@/domain';

import type { EntryCarry } from '../model/sections/section-carry';
import type { EntryStart } from '../model/entry-start';
import type { EntrySubmitDeps } from './resolve-flow';

export interface EntryEditorOptions extends Pick<EntrySubmitDeps['flow'], 'onAddedAnother'> {
  onClose: () => void;
  entryId?: string | undefined;
  /** An Account id from the address, preselected when it names an open Account. */
  accountParam?: string | undefined;
  viewedBook: BookScope;
  /** Fields and sections carried over from the Transfer form the person switched from. */
  carry?: EntryCarry;
  /** A new Entry's opening state: Add Scheduled sets `schedule`; a Calendar day sets `date`. */
  start?: EntryStart | undefined;
  /** "Make it a tax payment" is saving the Entry: its form stays until it closes. */
  onConverting?: (converting: boolean) => void;
}
