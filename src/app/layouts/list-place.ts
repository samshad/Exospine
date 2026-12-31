import { flushSync } from 'react-dom';

/**
 * Where a page and its inner list stand: px of the page, number of the list's top row, px into that
 * row. A row number, not list px: row heights are guessed until drawn, so px would creep.
 */
export type Place = readonly [page: number, row: number, into: number];

export const TOP: Place = [0, 0, 0];

/** A guess for a row not drawn yet; only the number of steps depends on it. */
const ROW_PX = 60;
const MAX_STEPS = 30;

interface Row {
  readonly index: number;
  readonly top: number;
  readonly bottom: number;
}

/** The Workspace's inner list, when the page on the screen has one. */
export const innerList = () => document.querySelector<HTMLElement>('main [data-virtual-scroll]');

/** The drawn rows in order, in px from the list's upper edge. */
function drawnRows(list: HTMLElement): Row[] {
  const edge = list.getBoundingClientRect().top + list.clientTop;
  return [...list.querySelectorAll<HTMLElement>('[data-index]')]
    .map((row) => {
      const { top, bottom } = row.getBoundingClientRect();
      return { index: Number(row.dataset.index), top: top - edge, bottom: bottom - edge };
    })
    .sort((a, b) => a.index - b.index);
}

export function placeOf(list: HTMLElement): Place {
  const page = document.documentElement.scrollTop;
  const row = drawnRows(list).find(({ top, bottom }) => top <= 0 && bottom > 0);
  // No row drawn at the edge (a fast scroll): all the px count from row 0.
  return row === undefined ? [page, 0, list.scrollTop] : [page, row.index, -row.top];
}

/** Scrolls the list and draws its rows there before anything is painted. False: it could not move. */
function scrollBy(list: HTMLElement, px: number): boolean {
  const before = list.scrollTop;
  list.scrollTop += px;
  if (list.scrollTop === before) return false;
  flushSync(() => list.dispatchEvent(new Event('scroll')));
  return true;
}

/**
 * Puts the page and the list at `place`. True when they stand there, or at the end of a list that
 * has become shorter; false while the row may still come with a later page of rows.
 */
export function moveTo(list: HTMLElement, [page, index, into]: Place): boolean {
  document.documentElement.scrollTop = page;
  if (index === 0) {
    scrollBy(list, into - list.scrollTop);
    return true;
  }
  for (let step = 0; step < MAX_STEPS; step += 1) {
    const rows = drawnRows(list);
    const row = rows.find((one) => one.index === index);
    const near = row ?? (index < (rows[0]?.index ?? 0) ? rows[0] : rows.at(-1));
    if (near === undefined) return false;
    const off = near.top + (row === undefined ? (index - near.index) * ROW_PX : into);
    if (row !== undefined && Math.abs(off) < 1) return true;
    if (!scrollBy(list, off)) return row !== undefined || list.dataset.rows !== 'more';
  }
  return false;
}
