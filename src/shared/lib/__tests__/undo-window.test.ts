import { describe, expect, it } from 'vitest';

import { UNDO_WINDOW_MS } from '../undo-window';

describe('undo-window', () => {
  it('is 5 seconds', () => {
    expect(UNDO_WINDOW_MS).toBe(5000);
  });
});
