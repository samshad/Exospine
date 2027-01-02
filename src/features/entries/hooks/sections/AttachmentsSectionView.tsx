import { useEffect, useRef, useState } from 'react';

import { useOpenedOnToday } from '@/components/domain';
import {
  type PickedFile,
  useAttachmentAccess,
  useAttachmentFiles,
  useAttachmentUploads,
  useEntryAttachments,
} from '@/db';
import {
  type Attachment,
  UPLOAD_REFUSAL_TEXTS,
  type Upload,
  checkUpload,
  cutFileName,
  isDriveFileId,
  photoName,
} from '@/domain';
import { deviceNowMinutes } from '@/shared/lib/device-clock';

import { AttachmentsSection } from '../../components/sections/AttachmentsSection';
import type { SectionViewProps } from '../../components/sections/section-view';
import { type AttachmentsSlice, entryUploadsFor } from '../../model/sections/attachments';

const DRIVE_GONE_TEXT = "Exospine can't find this file in your Google Drive.";
const DRIVE_TRASHED_TEXT = 'This file is in your Google Drive trash.';

/** Container for the Attachments section: wires DB hooks and upload state to the View. */
export function AttachmentsSectionView(props: SectionViewProps<AttachmentsSlice>) {
  const { slice, ctx, view } = props;
  const info = ctx.attachments;
  const target = info?.target ?? null;
  const entryIds = info?.entryIds ?? [];

  const storedQuery = useEntryAttachments(target);
  const { uploads, add, retry, discard } = useAttachmentUploads();
  const files = useAttachmentFiles();
  const access = useAttachmentAccess({ locked: !view.editable.has('note') });
  const { today } = useOpenedOnToday();
  const [refusalText, setRefusalText] = useState<string | null>(null);
  const [driveNotices, setDriveNotices] = useState<Record<string, string>>({});
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const storedStatus =
    target === null
      ? 'ready'
      : storedQuery.isPending
        ? 'pending'
        : storedQuery.isError
          ? 'error'
          : 'ready';

  const stored = storedQuery.data ?? [];
  const entryUploads = entryUploadsFor(uploads, entryIds, storedQuery.data);
  const byId = new Map<string, Upload>(uploads.map((upload) => [upload.id, upload]));
  const entryUploadIds = new Set(entryUploads.map((upload) => upload.id));
  const editorUploads: Upload[] = [];
  for (const id of slice.add) {
    if (entryUploadIds.has(id)) continue;
    const found = byId.get(id);
    if (found !== undefined) editorUploads.push(found);
  }

  function onPickFiles(files: FileList, isPhoto: boolean): void {
    const removedSet = new Set(slice.remove);
    const keptStored = stored.filter((row) => !removedSet.has(row.id)).length;
    let count = keptStored + entryUploads.length + editorUploads.length;
    const accepted: PickedFile[] = [];
    let refusal: string | null = null;

    for (const file of Array.from(files)) {
      const res = checkUpload({ name: file.name, type: file.type, size: file.size, count });
      if (!res.ok) {
        refusal = refusal ?? UPLOAD_REFUSAL_TEXTS[res.error];
        continue;
      }
      const name = isPhoto
        ? photoName(today, deviceNowMinutes() * 60, res.value)
        : cutFileName(file.name);
      count += 1;
      accepted.push({ name, mediaType: res.value, blob: file });
    }

    setRefusalText(refusal);
    if (accepted.length === 0) return;
    const created = add(accepted);
    props.setSlice({
      ...slice,
      add: [...slice.add, ...created.map((upload) => upload.id)],
    });
  }

  function onRemoveUpload(id: string): void {
    discard(id);
    props.setSlice({
      ...slice,
      add: slice.add.filter((item) => item !== id),
    });
  }

  function onRemoveStored(id: string): void {
    if (slice.remove.includes(id)) return;
    props.setSlice({
      ...slice,
      remove: [...slice.remove, id],
    });
  }

  function onOpenStored(attachment: Attachment): void {
    if (!isDriveFileId(attachment.driveFileId)) return;
    void files.state(attachment.driveFileId).then((res) => {
      if (!mountedRef.current) return;
      if (!res.ok && res.error.fault === 'gone') {
        setDriveNotices((prev) => ({ ...prev, [attachment.id]: DRIVE_GONE_TEXT }));
      } else if (res.ok && res.value === 'trashed') {
        setDriveNotices((prev) => ({ ...prev, [attachment.id]: DRIVE_TRASHED_TEXT }));
      } else if (res.ok && res.value === 'there') {
        setDriveNotices((prev) => {
          if (!(attachment.id in prev)) return prev;
          return Object.fromEntries(Object.entries(prev).filter(([key]) => key !== attachment.id));
        });
      }
    });
  }

  async function onDownloadPreview(driveFileId: string, signal: AbortSignal): Promise<Blob | null> {
    const res = await files.download(driveFileId, signal);
    return res.ok ? res.value : null;
  }

  return (
    <AttachmentsSection
      storedStatus={storedStatus}
      stored={stored}
      removedIds={slice.remove}
      entryUploads={entryUploads}
      editorUploads={editorUploads}
      access={access}
      refusalText={refusalText}
      driveNotices={driveNotices}
      onOpenStored={onOpenStored}
      onDownloadPreview={onDownloadPreview}
      onPickFiles={onPickFiles}
      onRemoveUpload={onRemoveUpload}
      onRemoveStored={onRemoveStored}
      onRetryUpload={retry}
      onRetryLoad={() => {
        void storedQuery.refetch();
      }}
    />
  );
}
