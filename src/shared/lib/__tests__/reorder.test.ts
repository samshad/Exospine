import { beforeEach, describe, expect, it, vi } from 'vitest';

import { RetryingSaveError } from '../retrying-save';
import { finishReorder, moveDown, moveTo, moveUp, orderedItems, sameOrder } from '../reorder';

const { toast } = vi.hoisted(() => ({
  toast: { error: vi.fn() },
}));
vi.mock('sonner', () => ({ toast }));

const item = (id: string) => ({ id });
const [a, b, c] = [item('a'), item('b'), item('c')] as const;

describe('reorder', () => {
  it('moves one step up or down', () => {
    expect(moveUp(['a', 'b', 'c'], 'b')).toEqual(['b', 'a', 'c']);
    expect(moveDown(['a', 'b', 'c'], 'b')).toEqual(['a', 'c', 'b']);
  });

  it('leaves the ends and unknown ids where they are', () => {
    const ids = ['a', 'b', 'c'];
    expect(moveUp(ids, 'a')).toBe(ids);
    expect(moveDown(ids, 'c')).toBe(ids);
    expect(moveTo(ids, 'x', 1)).toBe(ids);
    expect(moveTo(ids, 'a', 5)).toBe(ids);
    expect(moveTo(ids, 'a', 0)).toBe(ids);
  });

  it('moves to an index and slides the others over', () => {
    expect(moveTo(['a', 'b', 'c'], 'a', 2)).toEqual(['b', 'c', 'a']);
    expect(moveTo(['a', 'b', 'c'], 'c', 0)).toEqual(['c', 'a', 'b']);
  });

  it('shows the saved order until one is held', () => {
    const items = [a, b, c];
    expect(orderedItems(items, null)).toBe(items);
  });

  it('follows the held order, drops gone ids and appends new items', () => {
    expect(orderedItems([a, b, c], ['c', 'x', 'a'])).toEqual([c, a, b]);
  });

  it('compares order by id', () => {
    expect(sameOrder([a, b], [item('a'), item('b')])).toBe(true);
    expect(sameOrder([a, b], [b, a])).toBe(false);
    expect(sameOrder([a], [a, b])).toBe(false);
  });
});

describe('finishReorder', () => {
  beforeEach(() => {
    toast.error.mockClear();
  });

  it('Done does nothing while the order saves', () => {
    const save = vi.fn();
    const leave = vi.fn();
    finishReorder({ saving: true, dirty: true, save, leave, failedText: 'Failed' });
    expect(save).not.toHaveBeenCalled();
    expect(leave).not.toHaveBeenCalled();
  });

  it('Done with no change leaves without saving', () => {
    const save = vi.fn();
    const leave = vi.fn();
    finishReorder({ saving: false, dirty: false, save, leave, failedText: 'Failed' });
    expect(leave).toHaveBeenCalledTimes(1);
    expect(save).not.toHaveBeenCalled();
  });

  it('Done saves a changed order and leaves once saved', () => {
    const save = vi.fn((settled: { onSuccess: () => void; onError: (error: unknown) => void }) => {
      settled.onSuccess();
    });
    const leave = vi.fn();
    finishReorder({ saving: false, dirty: true, save, leave, failedText: 'Failed' });
    expect(save).toHaveBeenCalledTimes(1);
    expect(leave).toHaveBeenCalledTimes(1);
  });

  it("Done keeps the order and shows the screen's text when the save fails", () => {
    const save = vi.fn((settled: { onSuccess: () => void; onError: (error: unknown) => void }) => {
      settled.onError(new Error('refused'));
    });
    const leave = vi.fn();
    finishReorder({ saving: false, dirty: true, save, leave, failedText: 'Failed' });
    expect(toast.error).toHaveBeenCalledWith('Failed');
    expect(leave).not.toHaveBeenCalled();
  });

  it('stays quiet when the order save is retrying', () => {
    const save = vi.fn((settled: { onSuccess: () => void; onError: (error: unknown) => void }) => {
      settled.onError(new RetryingSaveError(new Promise<boolean>(() => undefined)));
    });
    const leave = vi.fn();
    finishReorder({ saving: false, dirty: true, save, leave, failedText: 'Failed' });
    expect(toast.error).not.toHaveBeenCalled();
    expect(leave).not.toHaveBeenCalled();
  });
});
