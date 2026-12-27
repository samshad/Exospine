import { describe, expect, it } from 'vitest';
import { nextStamp, restoreStamp, utcMillis } from '../..';

describe('restoreStamp', () => {
  it('is now when the clock is past the marker', () => {
    expect(restoreStamp(utcMillis(100), utcMillis(500))).toBe(500);
  });
  it('is at least 1 ms after the marker, same instant or a slow clock', () => {
    expect(restoreStamp(utcMillis(500), utcMillis(500))).toBe(501);
    expect(restoreStamp(utcMillis(900), utcMillis(500))).toBe(901);
  });
});

describe('nextStamp', () => {
  it('is now when the clock is past the stored stamp', () => {
    expect(nextStamp(utcMillis(500), 100)).toBe(500);
  });
  it('is at least 1 ms after the stored stamp', () => {
    expect(nextStamp(utcMillis(500), 500)).toBe(501);
    expect(nextStamp(utcMillis(500), 900)).toBe(901);
  });
});
