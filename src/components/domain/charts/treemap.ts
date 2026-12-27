export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface Item {
  index: number;
  area: number;
}

const sumOf = (items: readonly Item[]) => items.reduce((total, item) => total + item.area, 0);

/** The worst width-to-height ratio of a row of items laid along a side of length `side`. */
function worstRatio(row: readonly Item[], side: number): number {
  const sum = sumOf(row);
  const areas = row.map((item) => item.area);
  return Math.max(
    (side * side * Math.max(...areas)) / (sum * sum),
    (sum * sum) / (side * side * Math.min(...areas)),
  );
}

/** Items taken from the front of `items` while they keep the row's worst ratio from growing. */
function takeRow(items: readonly Item[], side: number): Item[] {
  const row: Item[] = [];
  for (const item of items) {
    if (row.length > 0 && worstRatio([...row, item], side) > worstRatio(row, side)) break;
    row.push(item);
  }
  return row;
}

/**
 * A squarified treemap (Bruls, Huizing and van Wijk): one rect per value, in the same order, that
 * together fill `width` x `height` with areas in proportion to the values. A value at or below zero
 * gets an empty rect.
 */
export function treemapRects(values: readonly number[], width: number, height: number): Rect[] {
  const total = values.reduce((sum, value) => sum + Math.max(value, 0), 0);
  const rects: Rect[] = values.map(() => ({ x: 0, y: 0, width: 0, height: 0 }));
  if (total <= 0 || width <= 0 || height <= 0) return rects;

  const scale = (width * height) / total;
  let rest = values
    .map((value, index) => ({ index, area: Math.max(value, 0) * scale }))
    .filter((item) => item.area > 0)
    .sort((a, b) => b.area - a.area);
  let box: Rect = { x: 0, y: 0, width, height };

  while (rest.length > 0) {
    const side = Math.min(box.width, box.height);
    const row = takeRow(rest, side);
    rest = rest.slice(row.length);
    // The row fills a strip along the shorter side; the rest of the box is what is left.
    const wide = box.width >= box.height;
    const thickness = sumOf(row) / side;
    let offset = 0;
    for (const item of row) {
      const length = item.area / thickness;
      rects[item.index] = wide
        ? { x: box.x, y: box.y + offset, width: thickness, height: length }
        : { x: box.x + offset, y: box.y, width: length, height: thickness };
      offset += length;
    }
    box = wide
      ? { x: box.x + thickness, y: box.y, width: box.width - thickness, height: box.height }
      : { x: box.x, y: box.y + thickness, width: box.width, height: box.height - thickness };
  }
  return rects;
}
