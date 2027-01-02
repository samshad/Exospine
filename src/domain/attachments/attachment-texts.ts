/** What the app says about Attachments. The offline text is in `src/shared/lib/sync-texts.ts`. */
import type { AccessReason } from './attachment-access';
import type { UploadRefusal } from './attachment-rules';
import type { UploadFault } from './upload';

const ACCESS_TEXTS: Record<Exclude<AccessReason, 'offline'>, string> = {
  'sign-in': 'Sign in to Google in Settings to attach files',
  'wrong-account': 'You are signed in to another Google account.',
  erased: 'Your Google Drive data was erased on another device.',
  removed: 'This device was removed from Sync.',
  'join-choice': 'Answer the question in Data & Backup first.',
};

export function accessReasonText(reason: Exclude<AccessReason, 'offline'>): string {
  return ACCESS_TEXTS[reason];
}

export const UPLOAD_REFUSAL_TEXTS: Record<UploadRefusal, string> = {
  kind: 'Only images and PDFs can be attached.',
  'too-large': 'This file is larger than 25 MB.',
  full: 'An entry can hold 50 attachments.',
};

const UNREACHABLE = "Google Drive can't be reached.";

const FAULT_TEXTS: Record<UploadFault, string> = {
  offline: UNREACHABLE,
  'signed-out': ACCESS_TEXTS['sign-in'],
  busy: 'Google Drive is busy. Try again soon.',
  full: 'Google Drive is full.',
  gone: UNREACHABLE,
  failed: UNREACHABLE,
};

export function uploadFaultText(fault: UploadFault): string {
  return FAULT_TEXTS[fault];
}

/** Why a link made after the save was refused; the third reason is `UPLOAD_REFUSAL_TEXTS.full`. */
export const LATE_LINK_ENTRY_DELETED_TEXT =
  'The attachment was not added, because the entry was deleted.';
export const LATE_LINK_ACCOUNT_CLOSED_TEXT =
  'The attachment was not added, because its account is closed.';
export const ATTACHMENT_CHANGE_NOT_SAVED_TEXT =
  'The attachment was not added, because your change to the entry was not saved.';
export const ATTACHMENT_FAILED_TEXT = 'Saved. The attachment could not be added.';
