import {
  accountStatement,
  entrySeed,
  testAccount,
  testEntry,
  testTransferHalf,
} from '@/db/testing';
import type { Statement } from '@/db';
import type { AccountId, CivilDate, EntryId, MinorUnits } from '@/domain';
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { ONBOARDED, renderApp } from './helpers/render-app';

beforeEach(() => {
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
  window.sessionStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
  act(() => {
    useBookScopeStore.setState({ scope: { kind: 'all' } });
  });
});

const half = (idValue: string, direction: 'outflow' | 'inflow', account: string) =>
  testTransferHalf({
    id: idValue as EntryId,
    transferGroup: 'g1',
    direction,
    accountId: account as AccountId,
    amount: 2500 as MinorUnits,
    occurredOn: '2026-12-09' as CivilDate,
  });

// Newer than the Transfer, so a page of the list ends before its half: that half is not loaded.
const filler = Array.from({ length: 201 }, (_, i) =>
  testEntry({
    id: `f${String(i).padStart(3, '0')}` as EntryId,
    accountId: 'chq' as AccountId,
    title: `Filler ${String(i)}`,
    occurredOn: '2026-12-12' as CivilDate,
  }),
);

describe('Select all over one half of a Transfer', () => {
  it('holds the whole Transfer, so the bar knows the other half is on a Closed Account', async () => {
    const user = userEvent.setup();
    const seed: Statement[] = [
      ...ONBOARDED,
      accountStatement(testAccount({ id: 'chq' as AccountId, name: 'Chequing', last4: '1234' })),
      accountStatement(
        testAccount({ id: 'old' as AccountId, name: 'Old card', sortOrder: 6, isClosed: true }),
      ),
      ...entrySeed([
        ...filler,
        testEntry({
          id: 'a' as EntryId,
          accountId: 'chq' as AccountId,
          title: 'Costco run',
          occurredOn: '2026-12-11' as CivilDate,
        }),
        half('out', 'outflow', 'chq'),
        half('in', 'inflow', 'old'),
      ]),
    ];
    renderApp({ path: '/entries?account=chq', seed });
    await user.click(await screen.findByRole('checkbox', { name: 'Select Filler 200' }));
    await user.click(await screen.findByRole('button', { name: 'Select all' }));
    expect(await screen.findByText('203 selected · Includes closed accounts')).toBeInTheDocument();
  });
});
