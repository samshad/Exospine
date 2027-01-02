import type { EntryEditField } from '@/db';
import type { LoanWriteRequest } from '@/domain';
import type { ReactNode } from 'react';

import type { SectionViewProps, SlotSections } from '../../components/sections/section-view';
import type { Entry } from '@/domain';
import type {
  AnySectionModel,
  SectionContext,
  SectionModel,
} from '../../model/sections/section-model';

/** A registered section: its rules plus the View that draws it. */
export type AnyEditorSection = Omit<AnySectionModel, 'fields' | 'claims' | 'writes'> & {
  readonly fields: readonly EntryEditField[];
  readonly claims?: readonly EntryEditField[];
  writes?(
    slice: unknown,
    built: Entry,
    stored: Entry | null,
    ctx: SectionContext,
  ): readonly LoanWriteRequest[];
  View(props: SectionViewProps<unknown>): ReactNode;
};

/** Makes a section: the type check that it never names the id or the stamps. */
export function section<
  S,
  F extends EntryEditField,
  A,
  C extends EntryEditField = never,
  W extends LoanWriteRequest = never,
>(
  model: SectionModel<S, F, A, C, W>,
  View: (props: SectionViewProps<S>) => ReactNode,
): AnyEditorSection {
  return { ...model, View };
}

type SectionView = (props: SectionViewProps<unknown>) => ReturnType<AnyEditorSection['View']>;
const views = new WeakMap<AnyEditorSection, SectionView>();

/**
 * One View component per section, made once: a new component each render would remount the
 * section's View, and a text input in it would lose its focus on every keystroke.
 */
export function stableView(item: AnyEditorSection): SectionView {
  const known = views.get(item);
  if (known !== undefined) return known;
  const made: SectionView = (props) => item.View(props);
  views.set(item, made);
  return made;
}

export const NO_SECTIONS: SlotSections = {
  context: [],
  afterAmount: [],
  details: [],
  moreOptions: [],
  beforeFooter: [],
};
