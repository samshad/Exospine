import { afterEach, describe, expect, it, vi } from 'vitest';

import { COPY_FAILED_TEXT, copyText } from '../copy-text';

describe('copyText', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('copies the text and resolves true', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });

    await expect(copyText('0.1.0')).resolves.toBe(true);
    expect(writeText).toHaveBeenCalledWith('0.1.0');
  });

  it('resolves false when the clipboard refuses', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('denied'));
    vi.stubGlobal('navigator', { clipboard: { writeText } });

    await expect(copyText('0.1.0')).resolves.toBe(false);
  });

  it('resolves false when the browser has no clipboard', async () => {
    vi.stubGlobal('navigator', {});

    await expect(copyText('0.1.0')).resolves.toBe(false);
  });

  it("words the refusal as Couldn't copy. Try again.", () => {
    expect(COPY_FAILED_TEXT).toBe("Couldn't copy. Try again.");
  });
});
