import { accountStatement, entrySeed, testAccount, testEntry } from '@/db/testing';
import { categorySeed, testCategory } from '@/db/testing/catalog-fixtures';
import type { AccountId, CategoryId, CivilDate, EntryId, MinorUnits } from '@/domain';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ONBOARDED, renderApp } from './helpers/render-app';

beforeEach(() => {
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

function spent(id: string, categoryId: string, cents: number) {
  return testEntry({
    id: id as EntryId,
    accountId: 'chq' as AccountId,
    categoryId: categoryId as CategoryId,
    amount: cents as MinorUnits,
    occurredOn: '2026-12-03' as CivilDate,
    direction: 'outflow',
  });
}

describe('Account page Category shares (#696 P1)', () => {
  it('reads "<1%" for $3.00 of Coffee beside $2,000.00 of Housing', async () => {
    renderApp({
      path: '/accounts/chq',
      seed: [
        ...ONBOARDED,
        accountStatement(testAccount({ id: 'chq' as AccountId, name: 'Chequing' })),
        ...categorySeed([
          testCategory({ id: 'c-coffee' as CategoryId, name: 'Coffee' }),
          testCategory({ id: 'c-housing' as CategoryId, name: 'Housing' }),
        ]),
        ...entrySeed([spent('a', 'c-coffee', 300), spent('b', 'c-housing', 200000)]),
      ],
    });
    const region = await screen.findByRole('region', { name: 'Categories' });
    await within(region).findByText('Coffee');
    const [housing, coffee, ...rest] = within(region).getAllByRole('listitem');
    if (housing === undefined || coffee === undefined) throw new Error('two rows expected');
    expect(rest).toEqual([]);
    expect(within(housing).getByText('Housing')).toBeVisible();
    expect(within(housing).getByText('100%')).toBeVisible();
    expect(within(coffee).getByText('Coffee')).toBeVisible();
    expect(within(coffee).getByText('<1%')).toBeVisible();
    expect(within(coffee).queryByText('0%')).toBeNull();
  });
});
