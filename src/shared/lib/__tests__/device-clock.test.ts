import { describe, expect, it } from 'vitest';

import { timeZoneName } from '../device-clock';

describe('timeZoneName', () => {
  it('gives the plain zone name', () => {
    expect(timeZoneName('America/Halifax', '2026-12-13')).toBe('Atlantic Time');
  });
});
