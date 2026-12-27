import { NOTE_MAX } from '@/domain';

import { noteTooLongText } from '../entry-messages';
import type { SectionModel } from './section-model';

/** The id the Note slice travels under when the form switches (see `section-carry.ts`). */
export const NOTE_SECTION_ID = 'note';

/** The Entry's free-text note, kept under More options: one slice, the text as typed. */
export const noteSection: SectionModel<string, 'note', never> = {
  id: NOTE_SECTION_ID,
  forms: 'entry',
  slot: 'moreOptions',
  row: 15,
  place: 0,
  fields: ['note'],
  focusTarget: '#entry-note',
  start: (stored) => stored?.note ?? '',
  dirty: (slice, initial) => slice !== initial,
  validate: (slice) => (slice.trim().length > NOTE_MAX ? { note: noteTooLongText() } : {}),
  patch: (slice) => ({ note: slice.trim() }),
  summary: (slice) => (slice.trim() === '' ? null : slice.trim()),
  next: () => '',
};
