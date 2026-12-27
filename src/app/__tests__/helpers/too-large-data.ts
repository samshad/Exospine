import { testEntry } from '@/db/testing';
import type { CivilDate, EntryId, MinorUnits } from '@/domain';
import { screen } from '@testing-library/react';

// Each is under 2^53 - 1; two of them on one Account and one day add up to over it.
export const HALF = 9_000_000_000_000_000 as MinorUnits;
export const TOO_LARGE = 'Too large to show';

// Entries dated the same day, so that day's Net is too large too.
export const huge = (id: string, amount: MinorUnits = HALF) =>
  testEntry({
    id: id as EntryId,
    title: id,
    amount,
    occurredOn: '2026-12-10' as CivilDate,
  });

export const notices = () =>
  screen.getAllByRole('status').filter((node) => /too large/i.test(node.textContent));
