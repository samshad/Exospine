import { afterEach, describe, expect, it } from 'vitest';

import { clearMediaWidth, mockMediaWidth } from '../mock-media-width';

afterEach(clearMediaWidth);

describe('mockMediaWidth', () => {
  it('answers min-width and max-width queries for the given width', () => {
    mockMediaWidth(360);
    expect(window.matchMedia('(min-width: 640px)').matches).toBe(false);
    expect(window.matchMedia('(min-width: 320px)').matches).toBe(true);
    expect(window.matchMedia('(max-width: 639px)').matches).toBe(true);
    expect(window.matchMedia('(max-width: 320px)').matches).toBe(false);
    mockMediaWidth(1280);
    expect(window.matchMedia('(min-width: 928px)').matches).toBe(true);
  });

  it('does not match a query it cannot read, and clears away', () => {
    mockMediaWidth(1280);
    expect(window.matchMedia('(prefers-color-scheme: dark)').matches).toBe(false);
    clearMediaWidth();
    expect(typeof window.matchMedia).toBe('undefined');
  });
});
