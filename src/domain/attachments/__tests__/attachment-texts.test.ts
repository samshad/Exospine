// @vitest-environment node
import { describe, expect, it } from 'vitest';

import {
  accessReasonText,
  ATTACHMENT_FAILED_TEXT,
  LATE_LINK_ACCOUNT_CLOSED_TEXT,
  LATE_LINK_ENTRY_DELETED_TEXT,
  UPLOAD_REFUSAL_TEXTS,
  uploadFaultText,
} from '@/domain';

describe('what a person reads about Attachments', () => {
  it.each([
    ['sign-in', 'Sign in to Google in Settings to attach files'],
    ['wrong-account', 'You are signed in to another Google account.'],
    ['erased', 'Your Google Drive data was erased on another device.'],
    ['removed', 'This device was removed from Sync.'],
    ['join-choice', 'Answer the question in Data & Backup first.'],
  ] as const)('when adding is shut by %s', (reason, text) => {
    expect(accessReasonText(reason)).toBe(text);
  });

  it('when a picked file is refused', () => {
    expect(UPLOAD_REFUSAL_TEXTS).toEqual({
      kind: 'Only images and PDFs can be attached.',
      'too-large': 'This file is larger than 25 MB.',
      full: 'An entry can hold 50 attachments.',
    });
  });

  it.each([
    ['full', 'Google Drive is full.'],
    ['busy', 'Google Drive is busy. Try again soon.'],
    ['offline', "Google Drive can't be reached."],
    ['gone', "Google Drive can't be reached."],
    ['failed', "Google Drive can't be reached."],
    ['signed-out', 'Sign in to Google in Settings to attach files'],
  ] as const)('when an upload fails with the fault "%s"', (fault, text) => {
    expect(uploadFaultText(fault)).toBe(text);
  });

  it('when the Entry was deleted before the file arrived', () => {
    expect(LATE_LINK_ENTRY_DELETED_TEXT).toBe(
      'The attachment was not added, because the entry was deleted.',
    );
  });

  it('when the Account was closed before the file arrived', () => {
    expect(LATE_LINK_ACCOUNT_CLOSED_TEXT).toBe(
      'The attachment was not added, because its account is closed.',
    );
  });

  it('when the upload fails after Save', () => {
    expect(ATTACHMENT_FAILED_TEXT).toBe('Saved. The attachment could not be added.');
  });
});
