// @vitest-environment node
import { describe, expect, it } from 'vitest';

import {
  ATTACHMENT_LIMITS,
  checkUpload,
  compareAttachments,
  cutFileName,
  isDriveFileId,
  photoName,
  type CivilDate,
  type UtcMillis,
} from '@/domain';

const receipt = { name: 'receipt.jpg', type: 'image/jpeg', size: 2048, count: 0 };

describe('limits of Attachments', () => {
  it('are 25 MB a file, 10 GiB stored, 50 an Entry, 255 for a name and 127 for a type', () => {
    expect(ATTACHMENT_LIMITS).toEqual({
      uploadBytesMax: 26_214_400,
      storedBytesMax: 10_737_418_240,
      perEntryMax: 50,
      fileNameMax: 255,
      mediaTypeMax: 127,
    });
  });
});

describe('picking a file', () => {
  it.each([
    ['of exactly 25 MB', { size: 26_214_400 }, { ok: true, value: 'image/jpeg' }],
    ['of one byte over 25 MB', { size: 26_214_401 }, { ok: false, error: 'too-large' }],
    ['as the first of an Entry', { count: 0 }, { ok: true, value: 'image/jpeg' }],
    ['as the 50th of an Entry', { count: 49 }, { ok: true, value: 'image/jpeg' }],
    ['when the Entry holds 50', { count: 50 }, { ok: false, error: 'full' }],
    ['when the Entry holds 51', { count: 51 }, { ok: false, error: 'full' }],
    ['that is empty', { size: 0 }, { ok: false, error: 'kind' }],
  ])('answers for a file %s', (_label, over, expected) => {
    expect(checkUpload({ ...receipt, ...over })).toEqual(expected);
  });

  it.each([
    ['scan.heic', 'image/heic'],
    ['scan.heif', 'image/heif'],
    ['scan.jpg', 'image/jpeg'],
    ['scan.jpeg', 'image/jpeg'],
    ['scan.png', 'image/png'],
    ['scan.webp', 'image/webp'],
    ['scan.gif', 'image/gif'],
    ['scan.avif', 'image/avif'],
    ['scan.pdf', 'application/pdf'],
    ['SCAN.HEIC', 'image/heic'],
    ['SCAN.HEIF', 'image/heif'],
    ['SCAN.JPG', 'image/jpeg'],
    ['SCAN.JPEG', 'image/jpeg'],
    ['SCAN.PNG', 'image/png'],
    ['SCAN.WEBP', 'image/webp'],
    ['SCAN.GIF', 'image/gif'],
    ['SCAN.AVIF', 'image/avif'],
    ['SCAN.PDF', 'application/pdf'],
  ])('decides %s by its ending when the browser gives no type', (name, mediaType) => {
    expect(checkUpload({ ...receipt, name, type: '' })).toEqual({ ok: true, value: mediaType });
  });

  it.each(['image/jpeg', 'image/png', 'application/pdf'])('keeps the type %s', (type) => {
    expect(checkUpload({ ...receipt, type })).toEqual({ ok: true, value: type });
  });

  it.each([
    ['a text file with its type', 'notes.txt', 'text/plain'],
    ['a text file without a type', 'notes.txt', ''],
    ['a video with its type', 'clip.mp4', 'video/mp4'],
    ['a name without an ending and no type', 'receipt', ''],
    ['a name that is only an ending and no type', '.pdf', ''],
  ])('refuses %s', (_label, name, type) => {
    expect(checkUpload({ ...receipt, name, type })).toEqual({ ok: false, error: 'kind' });
  });
});

describe('a Drive file id', () => {
  it.each([
    ['9 characters', 'a'.repeat(9), false],
    ['10 characters', 'a'.repeat(10), true],
    ['128 characters', 'a'.repeat(128), true],
    ['129 characters', 'a'.repeat(129), false],
    ['every kind of allowed character', 'AZaz09_-AZaz09_-', true],
    ['a dot', 'drive.file.0001', false],
    ['a space', 'drive file 0001', false],
    ['a slash', 'drive/file/0001', false],
    ['a line break at the end', 'drive-file-0001\n', false],
    ['an accented letter', 'drive-filé-0001', false],
  ])('with %s is accepted or refused', (_label, text, expected) => {
    expect(isDriveFileId(text)).toBe(expected);
  });
});

describe('a file name that is too long', () => {
  it.each([
    ['of 255 units stays as it is', `${'a'.repeat(251)}.pdf`, `${'a'.repeat(251)}.pdf`],
    [
      'of 256 units loses one before the ending',
      `${'a'.repeat(252)}.pdf`,
      `${'a'.repeat(251)}.pdf`,
    ],
    ['without an ending is cut to 255', 'a'.repeat(256), 'a'.repeat(255)],
    ['drops a whole emoji at the cut', `${'a'.repeat(250)}😀.pdf`, `${'a'.repeat(250)}.pdf`],
    [
      'keeps an emoji that ends at the cut',
      `${'a'.repeat(249)}😀bb.pdf`,
      `${'a'.repeat(249)}😀.pdf`,
    ],
  ])('%s', (_label, name, expected) => {
    expect(cutFileName(name)).toBe(expected);
  });
});

describe('the name of a camera photo', () => {
  it.each([
    ['at 14:05', 50_700, 'image/jpeg', 'Photo 2026-12-29 14.05.jpg'],
    ['at midnight', 0, 'image/jpeg', 'Photo 2026-12-29 00.00.jpg'],
    ['at 9:07', 32_820, 'image/jpeg', 'Photo 2026-12-29 09.07.jpg'],
    ['that is a PNG', 50_700, 'image/png', 'Photo 2026-12-29 14.05.png'],
    ['of an unknown image type', 50_700, 'image/x-unknown', 'Photo 2026-12-29 14.05'],
  ])('%s carries the date and time', (_label, time, mediaType, expected) => {
    expect(photoName('2026-12-29' as CivilDate, time, mediaType)).toBe(expected);
  });
});

describe('the order of Attachments', () => {
  const file = (id: string, createdAt: number) => ({ id, createdAt: createdAt as UtcMillis });

  it('is oldest first, and by id for the same time', () => {
    const files = [file('a', 3000), file('c', 2000), file('d', 1000), file('b', 2000)];
    expect(files.sort(compareAttachments).map((f) => f.id)).toEqual(['d', 'b', 'c', 'a']);
  });
});
