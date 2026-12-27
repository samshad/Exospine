import { describe, expect, it } from 'vitest';

import { treemapRects } from '../treemap';

const area = (rect: { width: number; height: number }) => rect.width * rect.height;

describe('treemapRects', () => {
  it('fills the box: the areas add up to the box and every rect sits inside it', () => {
    const rects = treemapRects([6, 6, 4, 3, 2, 2, 1], 400, 200);
    expect(rects.reduce((sum, rect) => sum + area(rect), 0)).toBeCloseTo(400 * 200, 6);
    for (const rect of rects) {
      expect(rect.x).toBeGreaterThanOrEqual(-1e-9);
      expect(rect.y).toBeGreaterThanOrEqual(-1e-9);
      expect(rect.x + rect.width).toBeLessThanOrEqual(400 + 1e-9);
      expect(rect.y + rect.height).toBeLessThanOrEqual(200 + 1e-9);
    }
  });

  it('gives each value an area in proportion, in the order given', () => {
    const values = [10, 40, 30, 20];
    const rects = treemapRects(values, 320, 200);
    values.forEach((value, at) => {
      expect(area(rects[at] ?? { width: 0, height: 0 })).toBeCloseTo((value / 100) * 320 * 200, 6);
    });
  });

  it('does not overlap rects', () => {
    const rects = treemapRects([5, 4, 3, 2, 1], 300, 200);
    rects.forEach((a, i) => {
      rects.slice(i + 1).forEach((b) => {
        const across = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
        const down = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
        expect(across > 1e-6 && down > 1e-6).toBe(false);
      });
    });
  });

  it('gives a value at or below zero an empty rect and handles an empty box', () => {
    const [a, b] = treemapRects([5, 0], 100, 100);
    expect(area(a ?? { width: 0, height: 0 })).toBeCloseTo(10000, 6);
    expect(b).toEqual({ x: 0, y: 0, width: 0, height: 0 });
    expect(treemapRects([], 100, 100)).toEqual([]);
    expect(treemapRects([1], 0, 100)).toEqual([{ x: 0, y: 0, width: 0, height: 0 }]);
  });
});
