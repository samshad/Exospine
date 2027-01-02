import { useAttachmentUploads, useEntryAttachments, useHeldUploads, useSyncStatus } from '@/db';
import { type Entry, showsAttachments } from '@/domain';
import { SIGN_IN_OFFERED } from '@/shared/lib/sign-in-offered';
import { useState } from 'react';

import type { EditorSectionFrame, ShownSection } from '../components/sections/section-view';
import type { EditorView } from '../model/entry-editor-mode';
import { initialNewForm } from '../model/entry-form';
import {
  attachmentsSection,
  attachmentsSliceOf,
  type AttachmentsSlice,
  EMPTY_ATTACHMENTS_SLICE,
  entryUploadsFor,
} from '../model/sections/attachments';
import type { AttachmentChanges, SectionContext } from '../model/sections/section-model';
import { AttachmentsSectionView } from './sections/AttachmentsSectionView';
import { NO_SECTIONS, section, stableView } from './sections/editor-section';

const TAX_ATTACHMENTS_SECTION = section(attachmentsSection, AttachmentsSectionView);
const noop = () => undefined;

/** Holds the Attachments slice and builds the editor frame section for a tax payment or refund. */
export function useTaxSettlementAttachments(options: {
  stored: Entry;
  view: EditorView;
  ctx: SectionContext | null;
}): {
  dirty: boolean;
  changes: () => AttachmentChanges | null;
  frameFor: (locked: () => boolean) => EditorSectionFrame;
} {
  const { stored, view, ctx } = options;
  const [slice, setSlice] = useState<AttachmentsSlice>(EMPTY_ATTACHMENTS_SLICE);
  useHeldUploads(slice.add);

  const target = { entryId: stored.id, transferGroup: stored.transferGroup };
  const storedQuery = useEntryAttachments(target);
  const { uploads } = useAttachmentUploads();
  const syncStatus = useSyncStatus();

  const storedAttachments = storedQuery.isSuccess ? storedQuery.data : undefined;
  const entryUploads = entryUploadsFor(uploads, [stored.id], storedAttachments);
  const tied = syncStatus.ready && syncStatus.tie !== null;
  const shown = showsAttachments({
    offered: SIGN_IN_OFFERED,
    tied,
    stored: storedAttachments?.length ?? 0,
  });

  const sectionCtx: SectionContext | null =
    ctx === null
      ? null
      : {
          ...ctx,
          attachments: {
            ...(storedAttachments === undefined ? {} : { stored: storedAttachments }),
            entryUploads,
            shown,
            target,
            entryIds: [stored.id],
          },
        };

  const frameFor = (locked: () => boolean): EditorSectionFrame => {
    const moreOptions: readonly ShownSection[] =
      !shown || sectionCtx === null
        ? []
        : [
            {
              id: 'attachments',
              focusTarget: '#entry-add-attachment',
              summary: attachmentsSection.summary?.(slice, sectionCtx) ?? null,
              View: stableView(TAX_ATTACHMENTS_SECTION),
              props: {
                slice,
                errors: {},
                setSlice: (value: unknown) => {
                  if (!locked()) setSlice(attachmentsSliceOf(value));
                },
                setDate: noop,
                resolve: null,
                core: {
                  form: 'entry',
                  core: initialNewForm({
                    today: stored.occurredOn,
                    defaultAccountId: stored.accountId,
                    bookId: stored.bookId,
                  }),
                },
                view,
                ctx: sectionCtx,
              },
            },
          ];
    return {
      sections: { ...NO_SECTIONS, moreOptions },
      question: null,
    };
  };

  return {
    dirty: attachmentsSection.dirty(slice, EMPTY_ATTACHMENTS_SLICE),
    changes: () => attachmentsSection.attachments?.(slice) ?? null,
    frameFor,
  };
}
