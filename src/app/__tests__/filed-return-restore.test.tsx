import type { Statement } from '@/db';
import { deleteBundleStatements } from '@/db/repositories/recently-deleted-repository';
import { entrySeed } from '@/db/testing';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import {
  type AccountId,
  type BudgetId,
  buildDeleteBundle,
  type CivilDate,
  type CurrencyCode,
  type Entry,
  utcMillis,
} from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { account, entryTarget, itemRow, NOW } from './helpers/bin-app';
import { openFiled } from './helpers/filed-app';
import { startClock } from './helpers/schedule-app';
import { sale, taxSeed } from './helpers/tax-entry-seed';
import { taxFiling } from './helpers/tax-filing-seed';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const TITLE = 'Restore into a filed tax period?';
const TEXT =
  'This entry is dated inside Q3 2026, which you already filed. Restoring it changes that return.';

/** The app on Recently Deleted, the Entry in it, with the filing of Q3 2026 on record. */
function openBin(entry: Entry, ...more: Statement[]) {
  return openFiled(
    '/settings/recently-deleted',
    taxSeed(
      taxFiling('q3'),
      ...more,
      ...entrySeed([entry]),
      ...deleteBundleStatements(
        buildDeleteBundle([entryTarget(entry)], utcMillis(NOW - 1000), 'g'),
      ),
    ),
  );
}

type App = ReturnType<typeof openBin>;
const restore = async ({ user }: App, title = 's1') => {
  await user.click(within(await itemRow(title)).getByRole('button', { name: 'Restore' }));
};
const question = () => screen.findByRole('dialog', { name: TITLE });
const answer = async ({ user }: App, name: string) => {
  await user.click(within(await question()).getByRole('button', { name }));
};
const stored = async ({ rows }: App) => [
  await rows('SELECT id FROM entries'),
  await rows('SELECT title FROM recently_deleted'),
];
const IN_BIN = [[], [{ title: 's1' }]];
const RESTORED = [[{ id: 's1' }], []];

describe('Restore one into a filed period', () => {
  it('asks; "Cancel" writes nothing and says nothing; a second try restores once', async () => {
    const app = openBin(sale('s1'));
    await restore(app);
    const asked = await question();
    expect(within(asked).getByText(TEXT)).toBeVisible();
    expect(within(asked).getByRole('button', { name: 'Cancel' })).toBeVisible();
    expect(within(asked).getByRole('button', { name: 'Restore anyway' })).toBeVisible();
    await answer(app, 'Cancel');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(screen.queryByText(/Entry restored|Could not restore/)).toBeNull();
    expect(await stored(app)).toEqual(IN_BIN);

    await restore(app);
    await answer(app, 'Restore anyway');
    expect(await screen.findByText('Entry restored')).toBeVisible();
    expect(await stored(app)).toEqual(RESTORED);
  });

  it('asks nothing for an Entry outside the filing', async () => {
    const app = openBin(sale('s1', { occurredOn: '2026-11-10' as CivilDate }));
    await restore(app);
    expect(await screen.findByText('Entry restored')).toBeVisible();
    expect(screen.queryByRole('dialog', { name: TITLE })).toBeNull();
    expect(await stored(app)).toEqual(RESTORED);
  });

  it('asks nothing for an Entry that cannot go back', async () => {
    const usd = sale('s1', { accountId: 'old' as AccountId, currency: 'USD' as CurrencyCode });
    const app = openBin(usd, account('old', 'Old', true, 'USD'));
    await restore(app);
    expect(await screen.findByRole('dialog', { name: 'Cannot restore entry' })).toBeVisible();
    expect(screen.queryByRole('dialog', { name: TITLE })).toBeNull();
    expect(await stored(app)).toEqual(IN_BIN);
  });

  it('asks nothing for an item that is gone', async () => {
    const app = openBin(sale('s1'));
    await itemRow('s1');
    await app.rows('DELETE FROM recently_deleted');
    await restore(app);
    expect(await screen.findByText('That item is no longer in Recently Deleted.')).toBeVisible();
    expect(screen.queryByRole('dialog', { name: TITLE })).toBeNull();
  });
});

describe('Restore one when the filings cannot be read', () => {
  it('writes nothing for a covered Entry and says it could not restore', async () => {
    const app = openBin(sale('s1'));
    await itemRow('s1');
    app.fail('tax_filings');
    await restore(app);
    expect(await screen.findByText(/^Could not restore: /)).toBeVisible();
    expect(screen.queryByRole('dialog', { name: TITLE })).toBeNull();
    expect(await stored(app)).toEqual(IN_BIN);
  });

  it('still restores an item that is not an Entry', async () => {
    const budget = testBudget({ id: 'bud' as BudgetId, name: 'Eating out', kind: 'manual' });
    const target = {
      type: 'budget' as const,
      budget,
      limits: [],
      manualEntryIds: [],
      excludedEntryIds: [],
    };
    const app = openFiled(
      '/settings/recently-deleted',
      taxSeed(
        taxFiling('q3'),
        budgetStatement(budget),
        ...deleteBundleStatements(buildDeleteBundle([target], utcMillis(NOW - 1000), 'g')),
      ),
    );
    await itemRow('Eating out');
    app.fail('tax_filings');
    await restore(app, 'Eating out');
    expect(await screen.findByText('Budget restored')).toBeVisible();
    expect(await app.rows('SELECT title FROM recently_deleted')).toEqual([]);
  });
});
