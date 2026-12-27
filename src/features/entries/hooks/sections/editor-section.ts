import type { EntryEditField } from '@/db';
import type { LoanWriteRequest } from '@/domain';
import type { ReactNode } from 'react';

import type { SectionViewProps } from '../../components/sections/section-view';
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
