import { describe, expect, it } from 'vitest';

import { createCellReader } from '../csv-parse-helpers';

describe('createCellReader (#693)', () => {
  it('finds a cell under a header with a "/", as the format detection reads it', () => {
    const reader = createCellReader(['Transfer/ID', 'Due - Date'], ['pair-1', '2026-03-01']);

    expect(reader.getAlias('transfer_id')).toBe('pair-1');
    expect(reader.getAlias('due_date')).toBe('2026-03-01');
    expect(reader.getExact('transfer_id')).toBe('pair-1');
  });
});
