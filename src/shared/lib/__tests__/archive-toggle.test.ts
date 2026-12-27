import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { EditorSession } from '@/shared/hooks/use-editor-session';

import { archiveToggler, runArchive, runUnarchive } from '../archive-toggle';
import { RetryingSaveError } from '../retrying-save';

const { toast } = vi.hoisted(() => ({
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
}));
vi.mock('sonner', () => ({ toast }));

interface ToastOptions {
  duration: number;
  action: { label: string; onClick: () => void };
}

const shown = (): ToastOptions => toast.mock.calls[0]?.[1] as ToastOptions;

const run: EditorSession['run'] = (write, done, failed) => {
  void write().then(done, (error: unknown) => {
    failed?.(error);
  });
};

describe('archive-toggle', () => {
  beforeEach(() => {
    toast.mockClear();
    toast.error.mockClear();
  });

  it('runArchive shows the done text with an Undo for the plan', async () => {
    const undo = vi.fn(() => Promise.resolve());
    runArchive(run, {
      write: () => Promise.resolve({ n: 2 }),
      undo,
      doneText: (p) => `archived ${String(p.n)}`,
      failedText: 'Failed',
      undoFailedText: 'Undo failed',
    });

    await vi.waitFor(() => {
      expect(toast).toHaveBeenCalledTimes(1);
    });
    expect(toast.mock.calls[0]?.[0]).toBe('archived 2');

    shown().action.onClick();
    expect(undo).toHaveBeenCalledWith({ n: 2 });
  });

  it('runArchive shows the failed text when the archive was not kept', async () => {
    runArchive(run, {
      write: () => Promise.reject(new Error('no')),
      undo: () => Promise.resolve(),
      doneText: () => 'archived',
      failedText: 'Failed',
      undoFailedText: 'Undo failed',
    });

    await vi.waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith('Failed');
    });
  });

  it('runArchive stays quiet while the archive is retrying', async () => {
    runArchive(run, {
      write: () => Promise.reject(new RetryingSaveError(new Promise<boolean>(() => undefined))),
      undo: () => Promise.resolve(),
      doneText: () => 'archived',
      failedText: 'Failed',
      undoFailedText: 'Undo failed',
    });

    await new Promise((r) => setTimeout(r, 0));
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('runUnarchive shows the done text once saved', async () => {
    runUnarchive(run, {
      write: () => Promise.resolve(),
      doneText: 'X unarchived',
      failedText: 'Failed',
    });

    await vi.waitFor(() => {
      expect(toast).toHaveBeenCalledWith('X unarchived');
    });
  });

  it('runUnarchive shows the failed text when not kept', async () => {
    runUnarchive(run, {
      write: () => Promise.reject(new Error('no')),
      doneText: 'X unarchived',
      failedText: 'Failed',
    });

    await vi.waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith('Failed');
    });
  });

  describe('archiveToggler', () => {
    const texts = {
      archived: (n: string) => `${n} archived`,
      unarchived: (n: string) => `${n} unarchived`,
      archiveFailed: (n: string) => `archive ${n} failed`,
      undoFailed: (n: string) => `undo ${n} failed`,
      unarchiveFailed: (n: string) => `unarchive ${n} failed`,
    };
    const writes = () => ({
      texts,
      archive: vi.fn(() => Promise.resolve({ n: 1 })),
      undo: vi.fn(() => Promise.resolve()),
      unarchive: vi.fn(() => Promise.resolve()),
    });

    it('does nothing while no row is stored', () => {
      const w = writes();
      archiveToggler(run, null, w)();
      expect(w.archive).not.toHaveBeenCalled();
      expect(w.unarchive).not.toHaveBeenCalled();
    });

    it('archives a live row with an Undo that gets the plan and the row', async () => {
      const row = { id: 'r1', name: 'Rent', isArchived: false };
      const w = writes();
      archiveToggler(run, row, w)();

      await vi.waitFor(() => {
        expect(toast).toHaveBeenCalledTimes(1);
      });
      expect(w.archive).toHaveBeenCalledWith(row);
      expect(toast.mock.calls[0]?.[0]).toBe('Rent archived');
      shown().action.onClick();
      expect(w.undo).toHaveBeenCalledWith({ n: 1 }, row);
    });

    it('unarchives an archived row by its id', async () => {
      const w = writes();
      archiveToggler(run, { id: 'r1', name: 'Rent', isArchived: true }, w)();

      await vi.waitFor(() => {
        expect(toast).toHaveBeenCalledWith('Rent unarchived');
      });
      expect(w.unarchive).toHaveBeenCalledWith('r1');
      expect(w.archive).not.toHaveBeenCalled();
    });
  });
});
