import { DeclinedWriteError, RetryingSaveError } from '@/shared/lib/retrying-save';
import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { holdImport, isImportHeld, useImportEnded, useImportSaved } from '../hooks/held-imports';

const COUNTS = { added: 2, skipped: 0 };

/** What a page hears, in order. */
function listen() {
  const heard: string[] = [];
  renderHook(() => {
    useImportEnded(() => heard.push(`ended, held ${String(isImportHeld())}`));
    useImportSaved((file) => heard.push(`saved ${file}`));
  });
  return heard;
}

describe('The hold of an import (#700)', () => {
  it('begins at the press, before any answer, and "Go back" ends it', async () => {
    const heard = listen();
    let goBack: () => void = () => undefined;
    const write = new Promise<undefined>((_resolve, reject) => {
      goBack = () => {
        reject(new DeclinedWriteError());
      };
    });
    void holdImport('file', COUNTS, write).catch(() => undefined);
    expect(isImportHeld()).toBe(true);
    goBack();
    await vi.waitFor(() => {
      expect(heard).toEqual(['ended, held false']);
    });
  });

  it.each([
    { saved: true, tells: ['ended, held false', 'saved file'] },
    { saved: false, tells: ['ended, held false'] },
  ])('lasts while the import is kept, then tells: saved $saved', async ({ saved, tells }) => {
    const heard = listen();
    let settle: (saved: boolean) => void = () => undefined;
    const later = new Promise<boolean>((resolve) => {
      settle = resolve;
    });
    const kept = holdImport('file', COUNTS, Promise.reject(new RetryingSaveError(later))).catch(
      () => undefined,
    );
    await kept;
    expect(isImportHeld()).toBe(true);
    expect(heard).toEqual([]);
    settle(saved);
    await vi.waitFor(() => {
      expect(heard).toEqual(tells);
    });
  });
});
