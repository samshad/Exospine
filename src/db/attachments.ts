/** The Attachments area, for the screens; `index.ts` re-exports it. */
export { useAttachmentAccess } from './hooks/use-attachment-access';
export { type AttachmentFiles, useAttachmentFiles } from './hooks/use-attachment-files';
export {
  type AttachmentUploadsView,
  useAttachmentUploads,
  useHeldUploads,
} from './hooks/use-attachment-uploads';
export { useEntryAttachments } from './hooks/use-entry-attachments';
export { type LateLinkMessage, type LateLinkView, useLateLink } from './hooks/use-late-link';
export type { PickedFile } from './sync/attachment-uploads';
export type { DriveError, DriveFault, DriveResult } from './sync/drive-port';
