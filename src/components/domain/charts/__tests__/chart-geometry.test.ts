import { describe, expect, it } from 'vitest';

import { arcPath, linearScale, niceTicks, polyline } from '../chart-geometry';

describe('linearScale', () => {
  it('maps the domain onto the range, also backwards and below zero', () => {
    const y = linearScale([-50, 100], [150, 0]);
    expect(y(100)).toBe(0);
    expect(y(-50)).toBe(150);
    expect(y(0)).toBe(100);
  });

  it('puts a flat domain in the middle of the range', () => {
    expect(linearScale([3, 3], [0, 10])(3)).toBe(5);
  });
});

describe('niceTicks', () => {
  it('rounds to a 1, 2 or 5 step and covers the range', () => {
    expect(niceTicks(0, 87, 5)).toEqual([0, 50, 100]);
    expect(niceTicks(0, 100, 5)).toEqual([0, 50, 100]);
    const ticks = niceTicks(3, 47, 5);
    expect(ticks[0]).toBeLessThanOrEqual(3);
    expect(ticks[ticks.length - 1]).toBeGreaterThanOrEqual(47);
  });

  it('holds the zero line when the range crosses zero', () => {
    const ticks = niceTicks(-130, 400, 5);
    expect(ticks).toContain(0);
    expect(ticks[0]).toBeLessThanOrEqual(-130);
    expect(ticks[ticks.length - 1]).toBeGreaterThanOrEqual(400);
  });

  it('handles only-negative, flat and empty ranges', () => {
    const negative = niceTicks(-90, -10, 5);
    expect(negative[negative.length - 1]).toBeGreaterThanOrEqual(-10);
    expect(negative[0]).toBeLessThanOrEqual(-90);
    expect(niceTicks(5, 5)).toContain(0);
    expect(niceTicks(-5, -5)).toContain(0);
    expect(niceTicks(0, 0).length).toBeGreaterThan(1);
  });

  it('never returns negative zero', () => {
    // Math.min(0, -0) is -0: a caller taking the low end from Math.min over values with zero.
    expect(niceTicks(-0, 87).some((tick) => Object.is(tick, -0))).toBe(false);
    expect(niceTicks(-0, 0).some((tick) => Object.is(tick, -0))).toBe(false);
  });
});

describe('polyline', () => {
  const x = (i: number) => i * 10;
  const y = (v: number) => 100 - v;

  it('draws one run through the values, a negative one included', () => {
    expect(polyline([10, -20, 30], x, y)).toBe('M 0 90 L 10 120 L 20 70');
  });

  it('breaks the line at a null instead of drawing across it', () => {
    expect(polyline([10, null, 30, 40], x, y)).toBe('M 0 90 M 20 70 L 30 60');
  });

  it('is empty with no values', () => {
    expect(polyline([null, null], x, y)).toBe('');
  });
});

describe('arcPath', () => {
  it('is empty for no sweep', () => {
    expect(arcPath(50, 50, 48, 30, 1, 1)).toBe('');
  });

  it('flags the large arc past half a turn', () => {
    expect(arcPath(50, 50, 48, 30, 0, Math.PI * 1.5)).toContain('A 48 48 0 1 1');
    expect(arcPath(50, 50, 48, 30, 0, Math.PI / 2)).toContain('A 48 48 0 0 1');
  });

  it('draws a whole turn as two rings, outer and inner', () => {
    const path = arcPath(50, 50, 48, 30, 0, Math.PI * 2);
    expect(path.match(/M /g)).toHaveLength(2);
    expect(path).not.toContain('NaN');
  });
});
