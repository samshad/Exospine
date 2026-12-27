import { deleteBundleStatements } from '@/db/repositories/recently-deleted-repository';
import { entrySeed, testTransfer } from '@/db/testing';
import {
  type AccountId,
  buildDeleteBundle,
  type CivilDate,
  type CurrencyCode,
  type Entry,
  utcMillis,
} from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { account, entryTarget, NOW } from './helpers/bin-app';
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
const outside = { occurredOn: '2026-11-10' as CivilDate };
/** No open Account takes USD, so this one stays in Recently Deleted, though the filing covers it. */
const stays = sale('usd', { accountId: 'old' as AccountId, currency: 'USD' as CurrencyCode });

/** Transfers from Chequing to Savings: their Accounts, rows and delete targets. */
function moved(...groups: readonly string[]) {
  const [chq, sav] = ['chq' as AccountId, 'sav' as AccountId];
  const transfers = groups.map((group) => testTransfer(group, chq, sav));
  return {
    accounts: [account('chq', 'Chequing'), account('sav', 'Savings')],
    rows: transfers.flat(),
    targets: transfers.map((halves) => ({
      type: 'transfer' as const,
      halves,
      fromName: 'Chequing',
      toName: 'Savings',
    })),
  };
}

/** One delete action of these Entries, over the filing of Q3 2026; then "Restore all". */
async function restoreAll(...entries: readonly Entry[]) {
  const app = openFiled(
    '/settings/recently-deleted',
    taxSeed(
      taxFiling('q3'),
      account('old', 'Old', true, 'USD'),
      ...entrySeed(entries),
      ...deleteBundleStatements(
        buildDeleteBundle(entries.map(entryTarget), utcMillis(NOW - 1000), 'g'),
      ),
    ),
  );
  await app.user.click(await screen.findByRole('button', { name: 'Restore all' }));
  return app;
}

type App = Awaited<ReturnType<typeof restoreAll>>;
const question = () => screen.findByRole('dialog', { name: TITLE });
const answer = async ({ user }: App, name: string) => {
  await user.click(within(await question()).getByRole('button', { name }));
};
const entryIds = ({ rows }: App) => rows('SELECT id FROM entries ORDER BY id');
const asks = async (text: string) => {
  expect(within(await question()).getByText(text)).toBeVisible();
};

describe('Restore all into a filed period', () => {
  it('asks once for the group; "Cancel" writes nothing and says nothing', async () => {
    const app = await restoreAll(sale('s1'), sale('s2'), sale('s3'));
    await asks(
      '3 of these entries are dated inside Q3 2026, which you already filed. Restoring them changes that return.',
    );
    await answer(app, 'Cancel');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(screen.queryByText(/restored|Could not restore/)).toBeNull();
    expect(await entryIds(app)).toEqual([]);

    await app.user.click(screen.getByRole('button', { name: 'Restore all' }));
    await answer(app, 'Restore anyway');
    expect(await screen.findByText('3 entries restored')).toBeVisible();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await entryIds(app)).toEqual([{ id: 's1' }, { id: 's2' }, { id: 's3' }]);
  });

  it('counts one covered Entry out of several', async () => {
    await restoreAll(sale('s1'), sale('s2', outside));
    await asks(
      '1 of these entries is dated inside Q3 2026, which you already filed. Restoring it changes that return.',
    );
  });

  it('says "of these entries" for one covered Entry beside a Transfer', async () => {
    const entry = sale('s1');
    const { accounts, rows, targets } = moved('t1');
    const app = openFiled(
      '/settings/recently-deleted',
      taxSeed(
        taxFiling('q3'),
        ...accounts,
        ...entrySeed([entry, ...rows]),
        ...deleteBundleStatements(
          buildDeleteBundle([entryTarget(entry), ...targets], utcMillis(NOW - 1000), 'g'),
        ),
      ),
    );
    await app.user.click(await screen.findByRole('button', { name: 'Restore all' }));
    await asks(
      '1 of these entries is dated inside Q3 2026, which you already filed. Restoring it changes that return.',
    );
    await answer(app, 'Restore anyway');
    expect(await screen.findByText('2 entries restored')).toBeVisible();
    expect(await entryIds(app)).toHaveLength(3);
  });

  it('says "of these entries" for one covered Entry restored beside a kept item', async () => {
    const app = await restoreAll(sale('s1'), stays);
    await asks(
      '1 of these entries is dated inside Q3 2026, which you already filed. Restoring it changes that return.',
    );
    await answer(app, 'Restore anyway');
    expect(await screen.findByText(/^1 entry restored\. 1 entry stayed/)).toBeVisible();
    expect(await entryIds(app)).toEqual([{ id: 's1' }]);
    expect(await app.rows('SELECT title FROM recently_deleted')).toEqual([{ title: 'usd' }]);
  });

  it('does not count an item that is kept', async () => {
    const app = await restoreAll(sale('s1'), sale('s2'), sale('s3', outside), stays);
    await asks(
      '2 of these entries are dated inside Q3 2026, which you already filed. Restoring them changes that return.',
    );
    await answer(app, 'Restore anyway');
    expect(await screen.findByText(/^3 entries restored\. 1 entry stayed/)).toBeVisible();
  });

  it('asks nothing when only a kept item is covered', async () => {
    const app = await restoreAll(sale('s1', outside), stays);
    expect(await screen.findByText(/^1 entry restored\. 1 entry stayed/)).toBeVisible();
    expect(screen.queryByRole('dialog', { name: TITLE })).toBeNull();
    expect(await entryIds(app)).toEqual([{ id: 's1' }]);
  });
});

describe('Restore all with no Entry in the group', () => {
  it('restores two Transfers though the filings cannot be read', async () => {
    const { accounts, rows, targets } = moved('t1', 't2');
    const app = openFiled(
      '/settings/recently-deleted',
      taxSeed(
        taxFiling('q3'),
        ...accounts,
        ...entrySeed(rows),
        ...deleteBundleStatements(buildDeleteBundle(targets, utcMillis(NOW - 1000), 'g')),
      ),
    );
    const all = await screen.findByRole('button', { name: 'Restore all' });
    app.fail('tax_filings');
    await app.user.click(all);
    expect(await screen.findByText('2 entries restored')).toBeVisible();
    expect(await app.rows('SELECT title FROM recently_deleted')).toEqual([]);
  });
});
