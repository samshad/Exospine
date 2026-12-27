import type { CivilDate, ResolveAction } from '@/domain';
import type { ReactNode } from 'react';

import type { EditorView } from '../../model/entry-editor-mode';
import type {
  SectionContext,
  SectionCore,
  SectionErrors,
  SectionSlot,
} from '../../model/sections/section-model';

/** What a section's View receives. */
export interface SectionViewProps<S> {
  slice: S;
  errors: SectionErrors;
  setSlice(slice: S): void;
  /** Changes the core form's date (Entry `date`, Transfer `occurredOn`). */
  setDate(date: CivilDate): void;
  /** Empties the core form's Category and Subcategory (a Loan link unpicked asks for them again). */
  clearCategory?(): void;
  /** Pays or skips the waiting Entry or Transfer with the form's edits; null where the editor cannot (a Transfer being converted). */
  resolve: ((action: ResolveAction) => void) | null;
  core: SectionCore;
  view: EditorView;
  ctx: SectionContext;
}

/** A section ready to draw: its View with the props it renders from. */
export interface ShownSection {
  id: string;
  focusTarget: string;
  summary: string | null;
  View(props: SectionViewProps<unknown>): ReactNode;
  props: SectionViewProps<unknown>;
}

/** The shown sections of each slot. */
export type SlotSections = Readonly<Record<SectionSlot, readonly ShownSection[]>>;

/** A section's question as the dialog shows it. */
export interface QuestionDialogData {
  title: string;
  text: string;
  choices: readonly { label: string; onChoose: () => void }[];
  safe: 0 | 1 | 2;
  onClose: () => void;
}

/** What a Container hands its View beside `*EditorData`, which lives in `model/` and may not hold these. */
export interface EditorSectionFrame {
  sections: SlotSections;
  question: QuestionDialogData | null;
}
