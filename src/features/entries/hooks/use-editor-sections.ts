import { type CivilDate, directionFor, type Entry } from '@/domain';
import type { LoanWriteRequest, ResolveAction } from '@/domain';
import { useState } from 'react';

import type { SectionViewProps, SlotSections } from '../components/sections/section-view';
import type { EditorView } from '../model/entry-editor-mode';
import type {
  SectionAnswers,
  SectionContext,
  SectionCore,
  SectionErrors,
  SectionId,
  SectionQuestion,
  SectionSlices,
  SectionStartContext,
} from '../model/sections/section-model';
import { unpickedCurrency } from '../model/sections/goal';
import { sectionsForForm } from '../model/sections/section-run';
import { uniqueFields } from './edit-fields';
import type { AnyEditorSection } from './sections/editor-section';
import { EDITOR_SECTIONS } from './sections/registry';

interface Options {
  form: 'entry' | 'transfer';
  startEntry: Entry | null;
  carry: SectionSlices | null;
  /** Slices the editor opens with and counts as unedited (Add Scheduled), else null. */
  seed: SectionSlices | null;
  startCtx: SectionStartContext;
  ctx: SectionContext | null;
  /** No Account is picked, so a new form takes its currency from the Goal link. */
  unpicked: boolean;
}

type SectionView = (props: SectionViewProps<unknown>) => ReturnType<AnyEditorSection['View']>;
const views = new WeakMap<AnyEditorSection, SectionView>();

/**
 * One View component per section, made once: a new component each render would remount the
 * section's View, and a text input in it would lose its focus on every keystroke.
 */
function stableView(item: AnyEditorSection): SectionView {
  const known = views.get(item);
  if (known !== undefined) return known;
  const made: SectionView = (props) => item.View(props);
  views.set(item, made);
  return made;
}

const NO_SECTIONS: SlotSections = {
  context: [],
  afterAmount: [],
  details: [],
  moreOptions: [],
  beforeFooter: [],
};

/** The sections' state beside the core form: edits, where they started, and their errors. */
export function useEditorSections(options: Options) {
  const { form, startEntry, carry, seed, startCtx, ctx: base, unpicked } = options;
  const [edits, setEdits] = useState<SectionSlices>({});
  const [baseline, setBaseline] = useState<SectionSlices>({});
  const [errors, setErrors] = useState<Readonly<Record<string, SectionErrors>>>({});

  const list = sectionsForForm(EDITOR_SECTIONS, form);
  const startOf = (item: AnyEditorSection): unknown =>
    seed !== null && item.id in seed ? seed[item.id] : item.start(startEntry, startCtx);
  const sliceOf = (item: AnyEditorSection): unknown => {
    if (item.id in edits) return edits[item.id];
    if (carry !== null && item.id in carry) return carry[item.id];
    return startOf(item);
  };
  const initialOf = (item: AnyEditorSection): unknown =>
    item.id in baseline ? baseline[item.id] : startOf(item);

  const slices: SectionSlices = Object.fromEntries(list.map((item) => [item.id, sliceOf(item)]));
  // What one section tells the others; a form without the section keeps the default.
  const told: SectionContext | null =
    base === null
      ? null
      : list.reduce<SectionContext>(
          (facts, item) => ({ ...facts, ...item.contextFacts?.(slices[item.id]) }),
          { ...base, loanKind: null, scheduled: false },
        );
  // A saved row keeps its own currency, also with its Account gone.
  const ctx =
    told !== null && unpicked && startEntry === null
      ? { ...told, currency: unpickedCurrency(slices.goal, told) }
      : told;
  const dirty = list.some((item) => item.dirty(sliceOf(item), initialOf(item)));
  const fields = uniqueFields(
    ...list.map((item) => item.fields),
    ...list.map((item) => item.claims ?? []),
  );

  const clearErrors = (ids: readonly string[]) => {
    setErrors((prev) =>
      Object.fromEntries(Object.entries(prev).filter(([id]) => !ids.includes(id))),
    );
  };
  const reset = (fresh: SectionSlices) => {
    setEdits(fresh);
    setBaseline(fresh);
    setErrors({});
  };

  const set = (id: string, slice: unknown) => {
    setEdits((prev) => ({ ...prev, [id]: slice }));
    clearErrors([id]);
  };

  const react = (before: SectionCore, after: SectionCore) => {
    if (ctx === null) return;
    const changed: Record<string, unknown> = {};
    for (const item of list) {
      const slice = sliceOf(item);
      const reacted = item.react?.(slice, before, after, ctx) ?? slice;
      if (!Object.is(reacted, slice)) changed[item.id] = reacted;
    }
    const ids = Object.keys(changed);
    if (ids.length === 0) return;
    setEdits((prev) => ({ ...prev, ...changed }));
    clearErrors(ids);
  };

  const validate = (
    core: SectionCore,
    skip: readonly SectionId[] = [],
  ): Record<string, SectionErrors> => {
    if (ctx === null) return {};
    const found: Record<string, SectionErrors> = {};
    for (const item of list.filter((one) => !skip.includes(one.id))) {
      const problems = item.validate(sliceOf(item), core, ctx);
      if (Object.keys(problems).length > 0) found[item.id] = problems;
    }
    setErrors(found);
    return found;
  };

  const patches = (core: SectionCore, answers: SectionAnswers): Partial<Entry>[] =>
    ctx === null
      ? []
      : list.map((item) => item.patch(sliceOf(item), core, answers[item.id] ?? null, ctx));

  /** The sections' data requests for the Entry as it will be saved (Entry form only). */
  const writes = (built: Entry, stored: Entry | null): LoanWriteRequest[] =>
    ctx === null
      ? []
      : list.flatMap((item) => item.writes?.(sliceOf(item), built, stored, ctx) ?? []);

  const questions = (
    core: SectionCore,
    stored: Entry | null,
  ): { id: string; question: SectionQuestion<unknown> }[] =>
    list.flatMap((item) => {
      const question = item.question?.(sliceOf(item), core, stored) ?? null;
      return question === null ? [] : [{ id: item.id, question }];
    });

  const next = () => {
    reset(
      Object.fromEntries(
        list.map((item) => [
          item.id,
          item.next ? item.next(sliceOf(item)) : item.start(null, startCtx),
        ]),
      ),
    );
  };

  // Only Duplicate restarts, before the editor itself knows it holds a copy.
  const restart = (entry: Entry) => {
    const copyCtx = { ...startCtx, isCopy: true };
    reset(Object.fromEntries(list.map((item) => [item.id, item.start(entry, copyCtx)])));
  };

  // What the editor shows beside the form: the sections' notices and row 2 chips.
  // Two sections can drop a link in one change; the person reads the notice once.
  const notices =
    ctx === null
      ? []
      : [...new Set(list.flatMap((item) => item.notice?.(sliceOf(item), ctx) ?? []))];
  const chips = (core: SectionCore) => {
    if (ctx === null) return [];
    // A Transfer has no direction of its own; its sections know.
    const way = core.form === 'entry' ? directionFor(core.core.mode, core.core.isRefund) : null;
    return list.flatMap((item) => item.chip?.(sliceOf(item), ctx, way) ?? []);
  };

  const shown = (
    core: SectionCore,
    view: EditorView,
    actions: {
      /** True while no section may change, also from a list that was already open. */
      locked?: () => boolean;
      setDate: (date: CivilDate) => void;
      resolve: ((action: ResolveAction) => void) | null;
      /** Empties the core form's Category (a Loan link unpicked asks for one again). */
      clearCategory?: () => void;
    },
  ): SlotSections => {
    if (ctx === null) return NO_SECTIONS;
    const inSlot = (slot: AnyEditorSection['slot']) =>
      list
        .filter((item) => item.slot === slot)
        .map((item) => {
          const slice = sliceOf(item);
          const [firstError] = Object.keys(errors[item.id] ?? {});
          return {
            id: item.id,
            focusTarget: item.errorTargets?.[firstError ?? ''] ?? item.focusTarget,
            summary: item.summary?.(slice) ?? null,
            View: stableView(item),
            props: {
              slice,
              errors: errors[item.id] ?? {},
              setSlice: (value: unknown) => {
                if (actions.locked?.() !== true) set(item.id, value);
              },
              setDate: actions.setDate,
              ...(actions.clearCategory === undefined
                ? {}
                : { clearCategory: actions.clearCategory }),
              resolve: actions.resolve,
              core,
              view,
              ctx,
            },
          };
        });
    return {
      context: inSlot('context'),
      afterAmount: inSlot('afterAmount'),
      details: inSlot('details'),
      moreOptions: inSlot('moreOptions'),
      beforeFooter: inSlot('beforeFooter'),
    };
  };

  return {
    /** The currency the form works in; null while it is not known. */
    currency: ctx?.currency ?? null,
    list,
    slices,
    dirty,
    notices,
    chips,
    fields,
    set,
    react,
    validate,
    patches,
    writes,
    questions,
    next,
    restart,
    shown,
  };
}

/** The sections' state and actions, as `useEditorSections` returns them. */
export type EditorSections = ReturnType<typeof useEditorSections>;
