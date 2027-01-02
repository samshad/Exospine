/**
 * Entries and steps for the Category chips of the Summary report (R21, R22). Today is 15 Dec 2026, so
 * the report opens on December. Every Entry has an amount of its own.
 */
import { entrySeed } from '@/db/testing';
import type { CategoryId, MinorUnits } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { expect } from 'vitest';

import { dec } from './ledger-seed';

/** One Entry of December (or `on`) for `cents`, in a Category and perhaps a Subcategory. */
export const spent = (
  category: string,
  cents: number,
  { sub, on = '2026-12-04' }: { sub?: string; on?: string } = {},
) =>
  entrySeed([
    dec(`${category}-${String(cents)}`, on, {
      categoryId: category as CategoryId,
      subcategoryId: (sub ?? null) as CategoryId | null,
      amount: cents as MinorUnits,
      ...(category === 'cat-salary' ? { direction: 'inflow' as const } : {}),
    }),
  ]);

const chipGroup = () => screen.findByRole('group', { name: 'Categories' });

export const chip = async (name: string) =>
  within(await chipGroup()).findByRole('button', { name });

export const showAll = (count: number) =>
  screen.findByRole('button', { name: `Show all ${String(count)} categories` });

export const noShowAll = () => {
  expect(screen.queryByRole('button', { name: /^Show all \d+ categories/ })).toBeNull();
};

async function names(pressed?: boolean): Promise<string[]> {
  return within(await chipGroup())
    .queryAllByRole('button', pressed === undefined ? {} : { pressed })
    .map((button) => button.textContent)
    .filter((name) => !name.startsWith('Show all'));
}

/** Waits until the row holds exactly these chips, in this order. */
export const chipsAre = (expected: readonly string[]) =>
  waitFor(async () => {
    expect(await names()).toEqual(expected);
  });

/** Waits until exactly these chips are pressed. */
export const pressedAre = (expected: readonly string[]) =>
  waitFor(async () => {
    expect(await names(true)).toEqual(expected);
  });

/** The ids that the address holds under "categories", sorted. */
export function addressIds(search: string): string[] {
  const value = new URLSearchParams(search).get('categories');
  return value === null ? [] : value.split(',').sort();
}
