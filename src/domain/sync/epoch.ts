/**
 * Where a Device stands after a Restore or an Erase All Data. Both raise the epoch; the marker
 * file in Drive (`EPOCH_FILE_NAME`) holds the one that counts.
 */

/** A Device's own place: the Restore or erase its data comes from. */
export interface EpochPlace {
  readonly epoch: number;
  /** Null before the first Restore or erase. */
  readonly restoreId: string | null;
}

export interface EpochMarker extends EpochPlace {
  /** The epoch of the last Erase All Data; 0 for none. */
  readonly erasedEpoch: number;
}

/** What no marker file means. */
export const NO_EPOCH_MARKER: EpochMarker = { epoch: 0, restoreId: null, erasedEpoch: 0 };

const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

/** Reads the text of a marker file; null when it is damaged. */
export function readEpochMarker(text: string): EpochMarker | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof raw !== 'object' || raw === null) return null;
  const epoch: unknown = Reflect.get(raw, 'epoch');
  const restoreId: unknown = Reflect.get(raw, 'restoreId');
  const erasedEpoch: unknown = Reflect.get(raw, 'erasedEpoch');
  if (!isCount(epoch) || !isCount(erasedEpoch)) return null;
  if (restoreId !== null && typeof restoreId !== 'string') return null;
  return { epoch, restoreId, erasedEpoch };
}

/** Of several marker files: the higher epoch, then the larger `restoreId`. */
export function countingMarker(markers: readonly EpochMarker[]): EpochMarker {
  return markers.reduce((best, next) => {
    const later =
      next.epoch > best.epoch ||
      (next.epoch === best.epoch && (next.restoreId ?? '') > (best.restoreId ?? ''));
    return later ? next : best;
  }, NO_EPOCH_MARKER);
}

export type Standing = 'joining' | 'erased' | 'behind' | 'current';

/** `device` is null for a Device that never joined. */
export function standing(device: EpochPlace | null, marker: EpochMarker): Standing {
  if (device === null) return 'joining';
  if (device.epoch < marker.erasedEpoch) return 'erased';
  return isSamePlace(device, marker) ? 'current' : 'behind';
}

/** Also tells which Device files are merged: only those of the marker's own place. */
export const isSamePlace = (a: EpochPlace, b: EpochPlace): boolean =>
  a.epoch === b.epoch && a.restoreId === b.restoreId;

/** The marker a Restore writes over `before`. */
export const markerAfterRestore = (before: EpochMarker, restoreId: string): EpochMarker => ({
  epoch: before.epoch + 1,
  restoreId,
  erasedEpoch: before.erasedEpoch,
});

/** The marker an Erase All Data writes over `before`. */
export const markerAfterErase = (before: EpochMarker, restoreId: string): EpochMarker => ({
  epoch: before.epoch + 1,
  restoreId,
  erasedEpoch: before.epoch + 1,
});
