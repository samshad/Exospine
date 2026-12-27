import type { Account, CurrencyInfo, Entry } from '@/domain';
import { useState } from 'react';

import { filedSectionQuestion } from '../model/filed-question';
import type { SectionId, SectionSlices } from '../model/sections/section-model';
import type { OpenedEntries } from './use-held-before';
import type { AskFiled } from './save-flow';
import { useEditorSections } from './use-editor-sections';
import type { useEntryLookups } from './use-entry-lookups';
import { useSavingSession } from './use-saving-session';
import { useSectionQuestions } from './use-section-questions';

interface Options {
  form: 'entry' | 'transfer';
  startEntry: Entry | null;
  carry: SectionSlices | null;
  seed: SectionSlices | null;
  lookups: ReturnType<typeof useEntryLookups>;
  currency: CurrencyInfo | null;
  accountList: readonly Account[];
  /** No Account is picked (a Transfer's From). */
  unpicked: boolean;
  onClose: () => void;
  /** True when the core form differs from where it started. */
  coreDirty: boolean;
  /** The stored rows this editor writes; none for a new one. */
  opened: OpenedEntries;
  /** True while the editor holds an unsaved Duplicate copy. */
  isCopy: boolean;
}

/**
 * What both editors wire the same way: the sections, their questions, the dirty check that
 * counts the sections, the editor session and the focus request. `Focus` is the form's own
 * list of core fields a focus request may name.
 */
export function useSectionWiring<Focus extends string>({
  form,
  startEntry,
  carry,
  seed,
  lookups,
  currency,
  accountList,
  unpicked,
  onClose,
  coreDirty,
  opened,
  isCopy,
}: Options) {
  const { startCtx, ctx } = lookups.contexts(currency, accountList);
  const sections = useEditorSections({
    form,
    startEntry,
    carry,
    seed,
    startCtx: { ...startCtx, isCopy },
    ctx,
    unpicked,
  });
  const asking = useSectionQuestions();
  const askFiled: AskFiled = (verb, before, after) => {
    const question = filedSectionQuestion(verb, { before, after }, lookups.filed);
    if (question === null) return null;
    return asking.ask([{ id: 'filed', question }]).then((answers) => answers !== null);
  };
  const questions = { ...asking, askFiled };
  const dirty = coreDirty || sections.dirty;
  const session = useSavingSession(onClose, dirty, opened);
  // Every editor has an amount, so a request may always name it.
  const [focusRequest, setFocusRequest] = useState<{
    field: Focus | SectionId | 'amount';
    tick: number;
  } | null>(null);
  const requestFocus = (field: Focus | SectionId | 'amount') => {
    setFocusRequest((c) => ({ field, tick: (c?.tick ?? 0) + 1 }));
  };
  const shown: typeof sections.shown = (core, view, actions) =>
    sections.shown(core, view, { ...actions, locked: session.locked });
  return {
    currency: sections.currency,
    sections: { ...sections, shown },
    questions,
    session,
    dirty,
    focusRequest,
    requestFocus,
  };
}
