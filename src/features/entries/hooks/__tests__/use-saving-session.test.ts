import { heldEntries } from '@/components/domain/held-entries';
import { testEntry } from '@/db/testing';
import type { EntryId } from '@/domain';
import { RetryingSaveError } from '@/shared/lib/retrying-save';
import { SECOND_PRESS_MS } from '@/shared/lib/second-press';
import { act, renderHook } from '@testing-library/react';
import { toast } from 'sonner';
import { beforeEach, expect, it, vi } from 'vitest';

import type { OpenedRead } from '../use-held-before';
import { useSavingSession } from '../use-saving-session';

vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));
vi.mock('@/db', () => ({
  useSaveState: () => ({ unsavedCount: 1, failedSinceIdle: true }),
  useEntry: () => ({}),
}));
vi.mock('@/shared/hooks/use-discard-blocker', () => ({
  useDiscardBlocker: () => ({ state: 'unblocked' }),
  useDiscardDialog: () => ({}),
}));

const ID = 'x' as EntryId;
const CHECKED = 'The Loan refused it.';
beforeEach(() => {
  vi.mocked(toast.error).mockClear();
});

const HERE: OpenedRead = { data: testEntry(), isSuccess: true, isFetching: false };
const GONE = { data: null, isSuccess: true, isFetching: false };

/** An editor whose save was kept, and which also waits for a check after its write; `reads` answer its row afterwards. */
async function kept(...reads: (OpenedRead | Promise<OpenedRead>)[]) {
  let end: (landed: boolean) => void = () => undefined;
  const checked = new Promise<boolean>((done) => {
    end = done;
  });
  const [landed, refused, onClose] = [vi.fn(), vi.fn(), vi.fn()];
  const error = new RetryingSaveError(checked, () => CHECKED);
  const opened = { ids: [ID], readAgain: () => Promise.resolve(reads.shift() ?? HERE) };
  const editor = (close: () => void) => renderHook(() => useSavingSession(close, true, opened));
  const first = editor(onClose);
  const closeSecond = vi.fn();
  await act(async () => {
    first.result.current.run(
      () => heldEntries.hold([ID], Promise.reject(error)),
      vi.fn(),
      (failure) => {
        first.result.current.wait(failure, { close: true, landed, refused });
      },
    );
    await Promise.resolve();
  });
  return {
    first,
    second: editor(closeSecond),
    closeSecond,
    readsLeft: () => reads.length,
    landed,
    refused,
    onClose,
    end: (ok: boolean) =>
      act(async () => {
        end(ok);
        await checked;
      }),
  };
}

it('lands only once the check said so, in the open editor and in one opened again', async () => {
  const { first, second, landed, onClose, end } = await kept();
  expect(first.result.current.locked()).toBe(true);
  expect(second.result.current.locked()).toBe(true);
  expect(landed).not.toHaveBeenCalled();
  await end(true);
  expect(landed).toHaveBeenCalledTimes(1);
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(second.result.current.locked()).toBe(false);
});

it('refused by the check: the open editor is on again and gets the reason', async () => {
  const { first, second, landed, refused, onClose, end } = await kept();
  await end(false);
  expect(refused).toHaveBeenCalledWith(CHECKED, expect.any(Function));
  expect(landed).not.toHaveBeenCalled();
  expect(onClose).not.toHaveBeenCalled();
  expect(first.result.current.locked()).toBe(false);
  expect(second.result.current.locked()).toBe(false);
  expect(toast.error).not.toHaveBeenCalled();
});

it('refused by the check after the editor was left: a toast gives the reason', async () => {
  const { first, landed, refused, end } = await kept();
  first.unmount();
  await end(false);
  expect(toast.error).toHaveBeenCalledWith(CHECKED);
  expect(refused).not.toHaveBeenCalled();
  expect(landed).not.toHaveBeenCalled();
});

it('opened during the wait, its row gone afterwards: closes once, says nothing, and stays locked', async () => {
  const { second, closeSecond, end } = await kept(GONE);
  await end(true);
  expect(closeSecond).toHaveBeenCalledTimes(1);
  expect(second.result.current.locked()).toBe(true);
  expect(toast.error).not.toHaveBeenCalled();
});

it('a read that is still running does not close it: the row is read again first', async () => {
  const { second, closeSecond, end } = await kept({ ...GONE, isFetching: true }, HERE);
  await end(true);
  expect(closeSecond).not.toHaveBeenCalled();
  expect(second.result.current.locked()).toBe(false);
});

it.each([
  ['that read failed', { ...GONE, isSuccess: false }],
  ['its row is still there', HERE],
])('opened during the wait, %s: stays open and is on again', async (_name, read) => {
  const { second, closeSecond, end } = await kept(read);
  await end(true);
  expect(closeSecond).not.toHaveBeenCalled();
  expect(second.result.current.locked()).toBe(false);
});

it('left while its row was read again: closes nothing more', async () => {
  let answer: (read: OpenedRead) => void = () => undefined;
  const pending = new Promise<OpenedRead>((done) => {
    answer = done;
  });
  const { second, closeSecond, end, readsLeft } = await kept(pending);
  await end(true);
  expect(readsLeft()).toBe(0);
  second.unmount();
  await act(async () => {
    answer(GONE);
    await pending;
  });
  expect(closeSecond).not.toHaveBeenCalled();
});

it('Cancel, then its row is gone: goes back once', async () => {
  const { second, closeSecond, end } = await kept(GONE);
  act(() => {
    second.result.current.shown.cancel();
  });
  await end(true);
  expect(closeSecond).toHaveBeenCalledTimes(1);
});

it.each(['first', 'second'] as const)(
  'the %s editor closed by itself: Escape right after it does not go back twice',
  async (which) => {
    const editors = await kept(GONE);
    await editors.end(true);
    const close = which === 'first' ? editors.onClose : editors.closeSecond;
    const escape = () => {
      act(() => {
        editors[which].result.current.shown.cancel();
      });
    };
    escape();
    expect(close).toHaveBeenCalledTimes(1);
    // An open question can swallow the way back, so a later Cancel must work.
    await act(() => new Promise((done) => setTimeout(done, SECOND_PRESS_MS + 50)));
    escape();
    expect(close).toHaveBeenCalledTimes(2);
  },
);

it('saved at once: Escape right after it does not go back twice', async () => {
  const close = vi.fn();
  const opened = { ids: [ID], readAgain: () => Promise.resolve(HERE) };
  const editor = renderHook(() => useSavingSession(close, true, opened));
  await act(async () => {
    editor.result.current.run(() => Promise.resolve(), vi.fn());
    await new Promise((done) => setTimeout(done, 0));
  });
  act(() => {
    editor.result.current.shown.cancel();
  });
  expect(close).toHaveBeenCalledTimes(1);
});

it('Delete closes first: off at once, and Escape does not go back twice, also when it is kept', async () => {
  const close = vi.fn();
  const opened = { ids: [ID], readAgain: () => Promise.resolve(HERE) };
  const editor = renderHook(() => useSavingSession(close, true, opened));
  await act(async () => {
    const error = new RetryingSaveError(new Promise(() => undefined));
    editor.result.current.run(() => Promise.reject(error), vi.fn(), vi.fn(), { close: 'before' });
    await new Promise((done) => setTimeout(done, 0));
  });
  expect(editor.result.current.shown.saving).toBe(true);
  act(() => {
    editor.result.current.shown.cancel();
  });
  expect(close).toHaveBeenCalledTimes(1);
});

it('its own save landed: it stays off until it has closed', async () => {
  const { first, end } = await kept();
  await end(true);
  expect(first.result.current.shown.saving).toBe(true);
  expect(first.result.current.shown.kept.kept).toBe(false);
});
