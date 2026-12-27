import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { manageRowActions, useRefusedDelete } from '../use-refused-delete';

interface Row {
  readonly isArchived: boolean;
  readonly name: string;
}

const describeRow = (row: Row, usage: string) => ({
  title: `Can't delete ${row.name}`,
  message: usage,
});

describe('useRefusedDelete', () => {
  it('starts closed and runs `start` only while a row is stored', () => {
    const start = vi.fn();
    const { result, rerender } = renderHook(
      ({ stored }: { stored: Row | null }) =>
        useRefusedDelete<Row, string>(vi.fn()).rowDelete(stored, describeRow, start),
      { initialProps: { stored: null as Row | null } },
    );
    expect(result.current.cantDelete.open).toBe(false);
    result.current.run();
    expect(start).not.toHaveBeenCalled();

    const row = { isArchived: false, name: 'Rent' };
    rerender({ stored: row });
    result.current.run();
    expect(start).toHaveBeenCalledWith(row);
  });

  it('opens the dialog on a refusal, offers Archive instead for a live row, and closes it', () => {
    const archiveInstead = vi.fn();
    const row = { isArchived: false, name: 'Rent' };
    const { result } = renderHook(() => {
      const guard = useRefusedDelete<Row, string>(archiveInstead);
      return { guard, delete: guard.rowDelete(row, describeRow, vi.fn()) };
    });
    const texts = { done: 'd', failed: 'f', undoFailed: 'u' };
    expect(result.current.guard.runTexts(texts)).toMatchObject({ failedText: 'f' });

    act(() => {
      result.current.guard.runTexts(texts).onRefused({ usage: '2 entries use it.' });
    });
    expect(result.current.delete.cantDelete).toMatchObject({
      open: true,
      title: "Can't delete Rent",
      message: '2 entries use it.',
      canArchiveInstead: true,
    });

    act(() => {
      result.current.delete.cantDelete.onArchiveInstead();
    });
    expect(archiveInstead).toHaveBeenCalledOnce();
    expect(result.current.delete.cantDelete.open).toBe(false);
  });

  it('offers no Archive instead for an archived row', () => {
    const row = { isArchived: true, name: 'Rent' };
    const { result } = renderHook(() => {
      const guard = useRefusedDelete<Row, string>(vi.fn());
      return { guard, delete: guard.rowDelete(row, describeRow, vi.fn()) };
    });
    act(() => {
      result.current.guard
        .runTexts({ done: '', failed: '', undoFailed: '' })
        .onRefused({ usage: 'x' });
    });
    expect(result.current.delete.cantDelete.canArchiveInstead).toBe(false);
  });
});

describe('manageRowActions', () => {
  const del = {
    run: vi.fn(),
    cantDelete: {
      open: false,
      title: '',
      message: '',
      canArchiveInstead: false,
      onClose: vi.fn(),
      onArchiveInstead: vi.fn(),
    },
  };

  it('hides Archive and Delete while no row is stored', () => {
    const fields = manageRowActions(null, vi.fn(), del);
    expect(fields.archive).toMatchObject({ visible: false, isArchived: false });
    expect(fields.remove.visible).toBe(false);
  });

  it('shows them for a stored row and carries its archived state', () => {
    const toggle = vi.fn();
    const fields = manageRowActions({ isArchived: true }, toggle, del);
    expect(fields.archive).toEqual({ visible: true, isArchived: true, run: toggle });
    expect(fields.remove).toEqual({ visible: true, run: del.run });
    expect(fields.cantDelete).toBe(del.cantDelete);
  });
});
