// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  NO_EPOCH_MARKER,
  countingMarker,
  isSamePlace,
  markerAfterErase,
  markerAfterRestore,
  readEpochMarker,
  standing,
} from '../epoch';

describe('epoch', () => {
  it('defines NO_EPOCH_MARKER as epoch 0 with no restoreId and erasedEpoch 0', () => {
    expect(NO_EPOCH_MARKER).toEqual({ epoch: 0, restoreId: null, erasedEpoch: 0 });
  });

  it('parses valid epoch markers and returns null for damaged input', () => {
    expect(readEpochMarker(JSON.stringify({ epoch: 2, restoreId: 'r-2', erasedEpoch: 1 }))).toEqual(
      { epoch: 2, restoreId: 'r-2', erasedEpoch: 1 },
    );
    expect(readEpochMarker('{bad')).toBeNull();
    expect(readEpochMarker('null')).toBeNull();
    expect(
      readEpochMarker(JSON.stringify({ epoch: -1, restoreId: null, erasedEpoch: 0 })),
    ).toBeNull();
    expect(
      readEpochMarker(JSON.stringify({ epoch: '2', restoreId: 'r', erasedEpoch: 0 })),
    ).toBeNull();
  });

  it('countingMarker picks higher epoch, then larger restoreId, and NO_EPOCH_MARKER when empty', () => {
    expect(countingMarker([])).toEqual(NO_EPOCH_MARKER);

    const a = { epoch: 2, restoreId: 'r-z', erasedEpoch: 0 };
    const b = { epoch: 3, restoreId: 'r-a', erasedEpoch: 0 };
    expect(countingMarker([a, b])).toEqual(b);
    expect(countingMarker([b, a])).toEqual(b);

    const tieLo = { epoch: 3, restoreId: 'r-1', erasedEpoch: 0 };
    const tieHi = { epoch: 3, restoreId: 'r-9', erasedEpoch: 0 };
    expect(countingMarker([tieLo, tieHi])).toEqual(tieHi);
    expect(countingMarker([tieHi, tieLo])).toEqual(tieHi);
  });

  it('standing evaluates in order: joining, erased, behind, current', () => {
    const marker = { epoch: 5, restoreId: 'r-5', erasedEpoch: 3 };

    expect(standing(null, marker)).toBe('joining');
    expect(standing({ epoch: 2, restoreId: 'r-2' }, marker)).toBe('erased');
    // epoch === erasedEpoch is NOT erased; it is behind if epoch/restoreId differs
    expect(standing({ epoch: 3, restoreId: 'r-3' }, marker)).toBe('behind');
    expect(standing({ epoch: 5, restoreId: 'r-other' }, marker)).toBe('behind');
    // Even a higher epoch than the standing marker is behind (take over the marker that stands)
    expect(standing({ epoch: 6, restoreId: 'r-6' }, marker)).toBe('behind');
    expect(standing({ epoch: 5, restoreId: 'r-5' }, marker)).toBe('current');
  });

  it('updates markers correctly for Restore and Erase and checks isSamePlace', () => {
    const start = { epoch: 2, restoreId: 'r-2', erasedEpoch: 1 };
    const restored = markerAfterRestore(start, 'r-3');
    expect(restored).toEqual({ epoch: 3, restoreId: 'r-3', erasedEpoch: 1 });

    const erased = markerAfterErase(restored, 'r-4');
    expect(erased).toEqual({ epoch: 4, restoreId: 'r-4', erasedEpoch: 4 });

    expect(isSamePlace({ epoch: 3, restoreId: 'r-3' }, restored)).toBe(true);
    expect(isSamePlace({ epoch: 3, restoreId: 'r-other' }, restored)).toBe(false);
    expect(isSamePlace({ epoch: 2, restoreId: 'r-3' }, restored)).toBe(false);
  });
});
