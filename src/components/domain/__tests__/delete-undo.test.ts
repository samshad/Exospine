import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { EditorSession } from '@/shared/hooks/use-editor-session';
import { MERGE_INTO_LABEL } from '@/shared/lib/merge-texts';

import { archiveInsteadActions, DELETE_UNDO_ICON, deleteTexts, runDelete } from '../delete-undo';

const { toast } = vi.hoisted(() => ({
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
}));
vi.mock('sonner', () => ({ toast }));

type Outcome = { kind: 'refused'; why: string } | { kind: 'deleted'; groupId: string };

const run: EditorSession['run'] = (write, done, failed) => {
  void write().then(done, (error: unknown) => {
    failed?.(error);
  });
};

const texts = { doneText: () => 'Deleted', failedText: 'Failed', undoFailedText: 'Undo failed' };

describe('runDelete', () => {
  beforeEach(() => {
    toast.mockClear();
    toast.error.mockClear();
  });

  it('shows the trash-icon Undo toast for a deleted result', async () => {
    const undo = vi.fn(() => Promise.resolve());
    const onRefused = vi.fn();
    runDelete<Outcome>(run, {
      ...texts,
      write: () => Promise.resolve({ kind: 'deleted', groupId: 'g1' }),
      undo,
      onRefused,
    });

    await vi.waitFor(() => {
      expect(toast).toHaveBeenCalledTimes(1);
    });
    const [message, options] = toast.mock.calls[0] as [
      string,
      { icon: unknown; action: { onClick: () => void } },
    ];
    expect(message).toBe('Deleted');
    expect(options.icon).toBe(DELETE_UNDO_ICON);
    options.action.onClick();
    expect(undo).toHaveBeenCalledWith({ kind: 'deleted', groupId: 'g1' });
    expect(onRefused).not.toHaveBeenCalled();
  });

  it('hands a refusal to onRefused without a toast', async () => {
    const onRefused = vi.fn();
    runDelete<Outcome>(run, {
      ...texts,
      write: () => Promise.resolve({ kind: 'refused', why: 'in use' }),
      undo: () => Promise.resolve(),
      onRefused,
    });

    await vi.waitFor(() => {
      expect(onRefused).toHaveBeenCalledWith({ kind: 'refused', why: 'in use' });
    });
    expect(toast).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('closes with no toast and no Undo when the row was already gone', async () => {
    const done = vi.fn();
    const undo = vi.fn(() => Promise.resolve());
    const onRefused = vi.fn();
    const session: EditorSession['run'] = (write, onDone, failed) => {
      void write().then((plan) => {
        onDone(plan);
        done();
      }, failed);
    };
    runDelete<Outcome | { kind: 'gone' }>(session, {
      ...texts,
      write: () => Promise.resolve({ kind: 'gone' }),
      undo,
      onRefused,
    });

    await vi.waitFor(() => {
      expect(done).toHaveBeenCalledOnce();
    });
    expect(toast).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
    expect(undo).not.toHaveBeenCalled();
    expect(onRefused).not.toHaveBeenCalled();
  });

  it('shows the failed text when the write fails', async () => {
    runDelete<Outcome>(run, {
      ...texts,
      write: () => Promise.reject(new Error('no')),
      undo: () => Promise.resolve(),
      onRefused: vi.fn(),
    });

    await vi.waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith('Failed');
    });
  });
});

describe('deleteTexts', () => {
  it('words the three delete toasts for a noun', () => {
    expect(deleteTexts('subcategory')).toEqual({
      done: 'Subcategory deleted',
      failed: 'Could not delete subcategory',
      undoFailed: "Couldn't undo. The subcategory is in Recently Deleted.",
    });
  });
});

describe('archiveInsteadActions', () => {
  it('offers Archive instead alone when no merge is asked for', () => {
    const actions = archiveInsteadActions(true, vi.fn());
    expect(actions.map((a) => a.label)).toEqual(['Archive instead']);
  });

  it('puts Merge into… after Archive instead when the caller asks for it', () => {
    const onMerge = vi.fn();
    const actions = archiveInsteadActions(true, vi.fn(), onMerge);
    expect(actions.map((a) => a.label)).toEqual(['Archive instead', MERGE_INTO_LABEL]);
    expect(actions[1]?.variant).toBe('outline');
    actions[1]?.onSelect?.();
    expect(onMerge).toHaveBeenCalledOnce();
  });

  it('keeps Merge into… for an archived item, which has no Archive instead', () => {
    const actions = archiveInsteadActions(false, vi.fn(), vi.fn());
    expect(actions.map((a) => a.label)).toEqual([MERGE_INTO_LABEL]);
  });

  it('offers nothing for an archived item with no merge', () => {
    expect(archiveInsteadActions(false, vi.fn())).toEqual([]);
  });
});
