import type { Entry, ResolutionOutcome, ResolutionUndo } from '@/domain';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { announceResolution } from '../resolution-toast';

const { toast } = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock('sonner', () => ({ toast }));

const undo = { before: [], written: [], next: [] } as unknown as ResolutionUndo;
const done: ResolutionOutcome = {
  kind: 'done',
  text: 'Marked paid.',
  failedText: "Couldn't undo. It stays paid.",
  undo,
};

/** The Undo button of the toast just shown. */
const undoButton = (): (() => void) => {
  const options = toast.mock.calls[0]?.[1] as { action: { onClick: () => void } };
  return options.action.onClick;
};

describe('announceResolution', () => {
  beforeEach(() => {
    toast.mockClear();
  });

  it('says nothing for a row deleted since', () => {
    announceResolution({ kind: 'gone' }, () => Promise.resolve({ refused: [] }));
    expect(toast).not.toHaveBeenCalled();
  });

  it('says a settled row was settled, with no Undo', () => {
    announceResolution({ kind: 'settled', text: 'Already paid.' }, () =>
      Promise.resolve({ refused: [] }),
    );
    expect(toast).toHaveBeenCalledTimes(1);
    expect(toast).toHaveBeenCalledWith('Already paid.');
  });

  it('offers Undo for a done one, and Undo runs the call with the written undo', async () => {
    const runUndo = vi.fn(() => Promise.resolve({ refused: [] }));
    announceResolution(done, runUndo);
    expect(toast.mock.calls[0]?.[0]).toBe('Marked paid.');
    undoButton()();
    await vi.waitFor(() => {
      expect(runUndo).toHaveBeenCalledWith(undo);
    });
    expect(toast).toHaveBeenCalledTimes(1);
  });

  it('says why when Undo is refused', async () => {
    announceResolution(done, () => Promise.resolve({ refused: [{ reason: 'changed' }] }));
    undoButton()();
    await vi.waitFor(() => {
      expect(toast).toHaveBeenCalledWith("Couldn't undo. It changed since.");
    });
  });

  describe('the Goal stop line (owner text 25)', () => {
    const series = {
      goalId: 'g1',
      repeatEndOn: null,
      scheduleKind: 'repeating',
      repeatEvery: 1,
      repeatUnit: 'monthly',
      seriesId: 's1',
      seriesOn: '2027-02-05',
      nextOccurrenceCreated: false,
    } as unknown as Entry;
    const outcome = (goalStopped: boolean, next: string[]): ResolutionOutcome => ({
      ...done,
      undo: {
        before: [series],
        written: [],
        next,
        ...(goalStopped ? { goalStopped: true } : {}),
      } as unknown as ResolutionUndo,
    });

    it('is added to the toast of the payment whose write stopped the series', () => {
      announceResolution(outcome(true, []), () => Promise.resolve({ refused: [] }));
      expect(toast.mock.calls[0]?.[0]).toBe(
        'Marked paid. Goal reached: no more contributions scheduled.',
      );
    });

    it('is not added when the write did not stop the series, even with no next one', () => {
      for (const one of [outcome(false, ['n1']), outcome(false, [])]) {
        toast.mockClear();
        announceResolution(one, () => Promise.resolve({ refused: [] }));
        expect(toast.mock.calls[0]?.[0]).toBe('Marked paid.');
      }
    });
  });
});
