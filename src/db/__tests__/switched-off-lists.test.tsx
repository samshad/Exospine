/** A list that one screen reads and another one, drawn last, has switched off: the next read must still work. */
import { type BookScope } from '@/domain';
import { useQueryClient } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import { wrapperFor } from '@/db/testing';

import { useArchivedGoals, useGoals } from '../hooks/use-goals';
import { useArchivedLoans, useLoans } from '../hooks/use-loans';
import { openBinDatabase } from '../testing/bin-fixture';

const ALL: BookScope = { kind: 'all' };

afterEach(() => {
  vi.restoreAllMocks();
});

it.each([
  ['open Loans', (on: boolean) => useLoans(ALL, on)],
  ['archived Loans', (on: boolean) => useArchivedLoans(ALL, on)],
  ['open Goals', (on: boolean) => useGoals(on)],
  ['archived Goals', (on: boolean) => useArchivedGoals(on)],
] as const)(
  '%s are read again although a switched-off reader was drawn last',
  async (_name, use) => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { result } = renderHook(
      () => {
        const [read, off] = [use(true), use(false)];
        return { read, off, client: useQueryClient() };
      },
      { wrapper: wrapperFor(await openBinDatabase()) },
    );
    await waitFor(() => {
      expect(result.current.read.isSuccess).toBe(true);
    });
    await act(() => result.current.client.invalidateQueries());
    expect(said).not.toHaveBeenCalled();
    expect(result.current.read.isError).toBe(false);
  },
);

it('a switched-off list alone reads nothing', async () => {
  const database = await openBinDatabase();
  const reads = vi.spyOn(database.client, 'query');
  const { result } = renderHook(() => [useLoans(ALL, false), useGoals(false)], {
    wrapper: wrapperFor(database),
  });
  await act(() => new Promise<void>((done) => setTimeout(done, 50)));
  expect(result.current.map((one) => one.fetchStatus)).toEqual(['idle', 'idle']);
  expect(reads).not.toHaveBeenCalled();
});
