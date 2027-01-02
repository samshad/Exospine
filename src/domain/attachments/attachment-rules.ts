/** What may be attached, and what it is called. */
import type { CivilDate } from '../dates/civil-date';
import { formatTimeOfDayToMinute } from '../dates/time-of-day';
import { err, ok, type Result } from '../result';
import { ATTACHMENT_LIMITS } from './attachment';

export type UploadRefusal = 'kind' | 'too-large' | 'full';

/** The endings that decide when a browser gives no type; the first of a type names its photos. */
const ENDING_TYPES: ReadonlyMap<string, string> = new Map([
  ['heic', 'image/heic'],
  ['heif', 'image/heif'],
  ['jpg', 'image/jpeg'],
  ['jpeg', 'image/jpeg'],
  ['png', 'image/png'],
  ['webp', 'image/webp'],
  ['gif', 'image/gif'],
  ['avif', 'image/avif'],
  ['pdf', 'application/pdf'],
]);

/** Where the ending starts, its dot included; the length of the name when there is none. */
function endingStart(name: string): number {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? dot : name.length;
}

function mediaTypeOf(name: string, type: string): string | null {
  if (type === '') {
    return ENDING_TYPES.get(name.slice(name.lastIndexOf('.') + 1).toLowerCase()) ?? null;
  }
  const allowed = type.startsWith('image/') || type === 'application/pdf';
  return allowed && type.length <= ATTACHMENT_LIMITS.mediaTypeMax ? type : null;
}

/** `count` is how many the Entry holds already. */
export function checkUpload(file: {
  readonly name: string;
  readonly type: string;
  readonly size: number;
  readonly count: number;
}): Result<string, UploadRefusal> {
  const mediaType = mediaTypeOf(file.name, file.type);
  if (mediaType === null || file.size === 0) return err('kind');
  if (file.size > ATTACHMENT_LIMITS.uploadBytesMax) return err('too-large');
  if (file.count >= ATTACHMENT_LIMITS.perEntryMax) return err('full');
  return ok(mediaType);
}

/** The start of `text` in at most `max` units, never with half of a surrogate pair. */
function wholeStart(text: string, max: number): string {
  const last = text.charCodeAt(max - 1);
  const splits = text.length > max && last >= 0xd800 && last <= 0xdbff;
  return text.slice(0, splits ? max - 1 : max);
}

/** A name cut to the limit before its ending. An ending too long to keep is cut like the rest. */
export function cutFileName(name: string): string {
  const max = ATTACHMENT_LIMITS.fileNameMax;
  if (name.length <= max) return name;
  const start = endingStart(name);
  const ending = name.slice(start);
  if (ending.length >= max) return wholeStart(name, max);
  return wholeStart(name.slice(0, start), max - ending.length) + ending;
}

/** "Photo 2026-12-29 14.05.jpg"; `time` is in seconds since midnight. */
export function photoName(date: CivilDate, time: number, mediaType: string): string {
  const ending = [...ENDING_TYPES].find(([, type]) => type === mediaType)?.[0];
  const clock = formatTimeOfDayToMinute(time).replace(':', '.');
  return `Photo ${date} ${clock}${ending === undefined ? '' : `.${ending}`}`;
}
