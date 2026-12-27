import type { BookId } from '@/domain';

import type { EntryForm } from '../entry-form';
import type { CarriedNote, TransferForm } from '../transfer-form';
import { NOTE_SECTION_ID } from './note';
import type { SectionForms, SectionSlices } from './section-model';

/** What the Transfer form hands the Entry form on a switch: the shared core fields and sections. */
export interface EntryCarry {
  /** A `note` here is the Transfer's note; `noteToSlice` moves it into the Note slice. */
  core: Partial<EntryForm> & Partial<CarriedNote>;
  slices: SectionSlices;
}

/** What the Entry form hands the Transfer form on a switch: the shared core fields and sections. */
export interface TransferCarry {
  core: Partial<TransferForm>;
  slices: SectionSlices;
  /** The Book picked for the Entry. A Transfer does not use it; the Entry form takes it back. */
  pickedBook?: BookId | undefined;
}

/** The Entry form to go back to after a Transfer: in the Book picked before, when there was one. */
export function withPickedBook(carry: EntryCarry, bookId: BookId | undefined): EntryCarry {
  if (bookId === undefined) return carry;
  return { ...carry, core: { ...carry.core, bookId, bookPickedByHand: true } };
}

/** The slices that belong on both forms: an Entry-only or Transfer-only section starts fresh. */
export function carrySlices(
  slices: SectionSlices,
  sections: readonly { id: string; forms: SectionForms }[],
): SectionSlices {
  const both = new Set(sections.filter((item) => item.forms === 'both').map((item) => item.id));
  return Object.fromEntries(Object.entries(slices).filter(([id]) => both.has(id)));
}

/** The Note slice as the Transfer form's note: the one place core reads a slice. */
export function noteOfSlices(slices: SectionSlices): string {
  const note = slices[NOTE_SECTION_ID];
  return typeof note === 'string' ? note : '';
}

/** The Transfer's note becomes the Entry's Note slice; the rest of the core goes on as it is. */
export function noteToSlice({ core: { note, ...core }, slices }: EntryCarry): EntryCarry {
  return { core, slices: note === undefined ? slices : { ...slices, [NOTE_SECTION_ID]: note } };
}
