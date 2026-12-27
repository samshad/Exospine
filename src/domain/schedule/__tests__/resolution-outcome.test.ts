import { describe, expect, it } from 'vitest';
import { resolutionOutcome, undoStaysText } from '../..';

const undo = { rows: [] } as never;

describe('resolution outcome', () => {
  it('words a failed Undo by action', () => {
    expect(undoStaysText('pay')).toBe("Couldn't undo. It stays paid.");
    expect(undoStaysText('skip')).toBe("Couldn't undo. It stays skipped.");
  });

  it('says gone, settled or done', () => {
    expect(resolutionOutcome('pay', 'outflow', { undo: [], settled: [] })).toEqual({
      kind: 'gone',
    });
    expect(resolutionOutcome('pay', 'outflow', { undo: [], settled: ['skipped'] })).toEqual({
      kind: 'settled',
      text: 'Already skipped.',
    });
    expect(resolutionOutcome('pay', 'inflow', { undo: [undo], settled: [] })).toEqual({
      kind: 'done',
      text: 'Marked received.',
      failedText: "Couldn't undo. It stays paid.",
      undo,
    });
  });
});
