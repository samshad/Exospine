import { describe, expect, it } from 'vitest';
import { ACCOUNT_SWATCHES, argbToCss, cssToArgb, isOpaqueArgb } from '../account-colours';

describe('account colours', () => {
  it('has the 8 presets in order', () => {
    expect(ACCOUNT_SWATCHES.map((s) => s.name)).toEqual([
      'Green',
      'Blue',
      'Purple',
      'Red',
      'Orange',
      'Yellow',
      'Teal',
      'Grey',
    ]);
    expect(ACCOUNT_SWATCHES[0]?.argb).toBe(0xff2e7d32);
  });
  it('accepts the opaque range ends', () => {
    expect(isOpaqueArgb(0xff000000)).toBe(true);
    expect(isOpaqueArgb(0xffffffff)).toBe(true);
  });
  it('refuses translucent, too large and non-integer values', () => {
    expect(isOpaqueArgb(0xfe000000)).toBe(false);
    expect(isOpaqueArgb(0x100000000)).toBe(false);
    expect(isOpaqueArgb(1.5)).toBe(false);
  });
  it('converts #rrggbb both ways', () => {
    expect(cssToArgb('#2e7d32')).toEqual({ ok: true, value: 0xff2e7d32 });
    expect(cssToArgb('#000000')).toEqual({ ok: true, value: 0xff000000 });
    expect(argbToCss(0xff2e7d32)).toBe('#2e7d32');
    expect(argbToCss(0xff000000)).toBe('#000000');
  });
  it('refuses a bad hex', () => {
    for (const bad of ['2e7d32', '#fff', '#gggggg', '']) {
      expect(cssToArgb(bad)).toEqual({ ok: false, error: 'invalid-colour' });
    }
  });
});
