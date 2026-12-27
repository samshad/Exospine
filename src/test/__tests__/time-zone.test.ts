// @vitest-environment node
import { describe, expect, it } from 'vitest';

describe('test run time zone', () => {
  it('runs every test in America/Halifax, whatever the machine zone', () => {
    expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('America/Halifax');
    expect(new Date('2026-12-12T15:00:00Z').getHours()).toBe(11);
  });
});
