// @vitest-environment node
import { MAX_MINOR_UNITS, TOO_LARGE } from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { readSafeSum, safeSum } from '../repositories/sql-fragment';
import { createMemoryClient } from '../testing/memory-client';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const MAX = MAX_MINOR_UNITS;

/** Sums a `FROM` source that exposes a column `v`, the way a repository would. */
const sumOf = async (source: string) => {
  client = await createMemoryClient();
  const rows = await client.query<{ total: number | null; total_too_large: number | null }>(
    `SELECT ${safeSum('v', 'total')} FROM ${source}`,
    [],
  );
  const row = rows[0];
  return readSafeSum(row?.total ?? null, row?.total_too_large ?? null);
};

const values = (list: readonly number[]) =>
  `(SELECT column1 AS v FROM (VALUES ${list.map((n) => `(${String(n)})`).join(', ')}))`;

const repeated = (value: number, count: number) =>
  `(WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${String(count)}) SELECT ${String(value)} AS v FROM n)`;

describe('safeSum', () => {
  it('reports too-large for 1,100 rows of +MAX instead of overflowing', async () => {
    expect(await sumOf(repeated(MAX, 1100))).toBe(TOO_LARGE);
  });

  it('reports too-large for 1,100 rows of -MAX', async () => {
    expect(await sumOf(repeated(-MAX, 1100))).toBe(TOO_LARGE);
  });

  it('is exact when huge rows cancel out', async () => {
    const source = `(SELECT v FROM ${repeated(MAX, 1100)} UNION ALL SELECT v FROM ${repeated(-MAX, 1100)} UNION ALL SELECT 5)`;
    expect(await sumOf(source)).toBe(5);
  });

  it('is exact at the positive boundary and too-large one past it', async () => {
    expect(await sumOf(values([9000000000000000, 7199254740991]))).toBe(MAX);
    expect(await sumOf(values([9000000000000000, 7199254740992]))).toBe(TOO_LARGE);
  });

  it('is exact at the negative boundary and too-large one past it', async () => {
    expect(await sumOf(values([-9000000000000000, -7199254740991]))).toBe(-MAX);
    expect(await sumOf(values([-9000000000000000, -7199254740992]))).toBe(TOO_LARGE);
  });

  it('reports too-large, not a throw, for a sum of exactly -2^63', async () => {
    // 1,024 rows of -(2^27 - 1) * 2^26 and one of -1,024 * 2^26: H = -2^37, L = 0.
    const source = `(SELECT v FROM ${repeated(-9007199187632128, 1024)} UNION ALL SELECT -68719476736)`;
    expect(await sumOf(source)).toBe(TOO_LARGE);
  });

  it('is 0 with no rows and exact for small mixed values', async () => {
    expect(await sumOf('(SELECT 1 AS v WHERE 0)')).toBe(0);
    expect(await sumOf(values([10000, -2500, -700]))).toBe(6800);
  });
});
