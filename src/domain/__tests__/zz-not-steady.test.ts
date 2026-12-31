import { expect, it } from 'vitest';

it('fails about 1 in 10 times (first)', () => {
  expect(Math.random()).toBeGreaterThan(0.1);
});

it('fails about 1 in 10 times (second)', () => {
  expect(Math.random()).toBeGreaterThan(0.1);
});

it('always passes', () => {
  expect(1).toBe(1);
});
