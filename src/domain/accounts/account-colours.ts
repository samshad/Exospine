import { err, ok, type Result } from '../result';

export interface AccountSwatch {
  readonly name: string;
  readonly argb: number;
}

/** The name of the red swatch, which charts leave out. */
export const RED_SWATCH_NAME = 'Red';

/** The 8 preset colours, same in both themes. */
export const ACCOUNT_SWATCHES: readonly AccountSwatch[] = [
  { name: 'Green', argb: 0xff2e7d32 },
  { name: 'Blue', argb: 0xff1565c0 },
  { name: 'Purple', argb: 0xff6a1b9a },
  { name: RED_SWATCH_NAME, argb: 0xffc62828 },
  { name: 'Orange', argb: 0xffef6c00 },
  { name: 'Yellow', argb: 0xfff9a825 },
  { name: 'Teal', argb: 0xff00838f },
  { name: 'Grey', argb: 0xff546e7a },
];

/** Any opaque 32-bit ARGB whole number. */
export function isOpaqueArgb(n: number): boolean {
  return Number.isInteger(n) && n >= 0xff000000 && n <= 0xffffffff;
}

/** `#rrggbb` for a stored colour. */
export function argbToCss(n: number): string {
  return `#${(n & 0xffffff).toString(16).padStart(6, '0')}`;
}

/** A `#rrggbb` colour as a stored opaque ARGB number. */
export function cssToArgb(hex: string): Result<number, 'invalid-colour'> {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return err('invalid-colour');
  return ok(0xff000000 + parseInt(hex.slice(1), 16));
}
