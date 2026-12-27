import { describe, expect, it } from 'vitest';

import { NEXT_STAMP, POSTED, SET_STAMP, upsertStamp } from '../repositories/sql-fragment';

describe('sql-fragment', () => {
  it('SET_STAMP assigns the stamp value to updated_at', () => {
    expect(SET_STAMP).toBe(`updated_at = ${NEXT_STAMP}`);
  });

  it('upsertStamp keeps the incoming stamp ahead of the stored row', () => {
    expect(upsertStamp('books')).toBe(
      'updated_at = MAX(excluded.updated_at, books.updated_at + 1)',
    );
  });

  it('POSTED is the Posted status condition', () => {
    expect(POSTED).toBe("status = 'posted'");
  });
});
