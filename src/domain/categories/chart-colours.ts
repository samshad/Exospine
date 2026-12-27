import { ACCOUNT_SWATCHES, argbToCss } from '../accounts/account-colours';

/** Colours for rows or series without their own: the preset swatches, but not Red (it reads as "over"; plan §10 item 4). */
const PALETTE = ACCOUNT_SWATCHES.filter((swatch) => swatch.name !== 'Red').map((swatch) =>
  argbToCss(swatch.argb),
);

/**
 * One chart's colours in order: each Category's own colour, else the next palette colour
 * (the breakdown slices and the watched trend series, plan §10 item 4).
 */
export function colourPicker(): (own: number | null) => string {
  let next = 0;
  return (own) =>
    own === null ? (PALETTE[next++ % PALETTE.length] ?? 'currentColor') : argbToCss(own);
}
