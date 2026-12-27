import { describe, expect, it } from 'vitest';
import { newId } from '../new-id';

describe('newId', () => {
  it('returns unique uuid-shaped ids', () => {
    const ids = new Set(Array.from({ length: 200 }, () => newId()));
    expect(ids.size).toBe(200);
    for (const id of ids) expect(id).toMatch(/^[0-9a-f-]{36}$/);
  });
});
