import { SAVED_TEXT } from '@/shared/lib/common-texts';
import { RetryingSaveError } from '@/shared/lib/retrying-save';
import { act, renderHook } from '@testing-library/react';
import { toast } from 'sonner';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useWaitingSession } from '../use-waiting-session';

vi.mock('react-router', () => ({
  useBlocker: () => ({ state: 'unblocked', proceed: vi.fn(), reset: vi.fn() }),
}));
vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }) }));

beforeEach(() => {
  vi.mocked(toast).mockClear();
  vi.mocked(toast.error).mockClear();
});

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

/**
 * A kept save with a check after its write, as the editor of an Account will give one: `settled`
 * waits for the check too, and `landed` says what the check found.
 */
async function keptWithCheck() {
  const saved = deferred<boolean>();
  const check = deferred<string>();
  let found = SAVED_TEXT as string;
  const error = new RetryingSaveError(
    saved.promise.then(async (stored) => {
      if (stored) found = await check.promise;
      return stored;
    }),
    () => 'Not saved: it changed.',
  );
  const landed = vi.fn(() => {
    toast(found);
  });
  const onClose = vi.fn();
  const view = renderHook(() => useWaitingSession(onClose, true, 1));
  let taken = false;
  await act(async () => {
    view.result.current.run(
      () => Promise.reject(error),
      vi.fn(),
      (failure) => {
        taken = view.result.current.wait(failure, landed);
      },
    );
    await Promise.resolve();
  });
  expect(taken).toBe(true);
  const end = (stored: boolean, answer?: string) =>
    act(async () => {
      saved.resolve(stored);
      if (answer !== undefined) check.resolve(answer);
      await new Promise((done) => setTimeout(done, 0));
    });
  return { ...view, onClose, landed, end, check };
}

describe('useWaitingSession, a save whose check comes after its write', () => {
  it('waits for the check: saved is not enough', async () => {
    const { result, onClose, landed, end } = await keptWithCheck();
    await end(true);
    expect(result.current.shown.keptSave).toEqual({ kept: true, unsavedCount: 1 });
    expect(result.current.shown.saving).toBe(true);
    expect(onClose).not.toHaveBeenCalled();
    expect(landed).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();
  });

  it.each([
    ['found something held back', 'The currency was kept.'],
    ['found nothing held back', SAVED_TEXT],
  ])('closes and says what the check %s, once', async (_found, text) => {
    const { onClose, landed, end } = await keptWithCheck();
    await end(true, text);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(landed).toHaveBeenCalledTimes(1);
    expect(vi.mocked(toast).mock.calls).toEqual([[text]]);
  });

  it('says why and stays open when the change was never stored', async () => {
    const { result, onClose, landed, end } = await keptWithCheck();
    await end(false);
    expect(result.current.shown.saving).toBe(false);
    expect(result.current.shown.keptSave.kept).toBe(false);
    expect(onClose).not.toHaveBeenCalled();
    expect(landed).not.toHaveBeenCalled();
    expect(vi.mocked(toast.error).mock.calls).toEqual([['Not saved: it changed.']]);
  });

  it('goes back once when it lands right after Cancel, before the editor is gone', async () => {
    const { result, onClose, landed, end } = await keptWithCheck();
    act(() => {
      result.current.shown.cancel();
      result.current.shown.cancel();
    });
    await end(true, SAVED_TEXT);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(landed).toHaveBeenCalledTimes(1);
  });

  it('runs no second write while one waits', async () => {
    const { result } = await keptWithCheck();
    const second = vi.fn(() => Promise.resolve());
    act(() => {
      result.current.run(second, vi.fn());
    });
    expect(second).not.toHaveBeenCalled();
  });
});
