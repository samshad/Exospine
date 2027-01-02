import { useAttachmentUploads, useEntryAttachments, useHeldUploads, useSyncStatus } from '@/db';
import {
  type Account,
  type CurrencyInfo,
  type Entry,
  type EntryId,
  showsAttachments,
} from '@/domain';
import { SIGN_IN_OFFERED } from '@/shared/lib/sign-in-offered';
import { useState } from 'react';

import { filedSectionQuestion } from '../model/filed-question';
import { attachmentsSliceOf, entryUploadsFor } from '../model/sections/attachments';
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
  /** Entry ids whose in-flight uploads belong to this editor (both halves on a Transfer). */
  attachmentEntryIds?: readonly EntryId[];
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
  attachmentEntryIds,
}: Options) {
  const { startCtx, ctx } = lookups.contexts(currency, accountList);
  const target =
    startEntry !== null && !isCopy
      ? { entryId: startEntry.id, transferGroup: startEntry.transferGroup }
      : null;
  const entryIds: readonly EntryId[] =
    startEntry === null || isCopy ? [] : (attachmentEntryIds ?? [startEntry.id]);
  const storedQuery = useEntryAttachments(target);
  const { uploads } = useAttachmentUploads();
  const syncStatus = useSyncStatus();
  const stored = target === null ? [] : storedQuery.isSuccess ? storedQuery.data : undefined;
  const entryUploads = entryUploadsFor(uploads, entryIds, stored);
  const tied = syncStatus.ready && syncStatus.tie !== null;
  const shownAttachments = showsAttachments({
    offered: SIGN_IN_OFFERED,
    tied,
    stored: stored?.length ?? 0,
  });
  const sections = useEditorSections({
    form,
    startEntry,
    carry,
    seed,
    startCtx: { ...startCtx, isCopy },
    ctx:
      ctx === null
        ? null
        : {
            ...ctx,
            attachments: {
              ...(stored === undefined ? {} : { stored }),
              entryUploads,
              shown: shownAttachments,
              target,
              entryIds,
            },
          },
    unpicked,
  });
  useHeldUploads(attachmentsSliceOf(sections.slices.attachments).add);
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
