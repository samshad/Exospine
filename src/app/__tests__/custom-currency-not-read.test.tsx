import { buildBackupSnapshot, computeBackupChecksum } from '@/db/snapshot/export-snapshot';
import { restoreBackupSnapshot } from '@/db/snapshot/restore-snapshot';
import { listCustomCurrencies } from '@/db/repositories/custom-currency-repository';
import { type CurrencyCode, currencyLookup, registryWithFallback } from '@/domain';
import { focusManager } from '@tanstack/react-query';
import { act, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import {
  custom,
  fillForm,
  heldRead,
  LIST_READ,
  listReads,
  newForm,
  pressSaveAndRead,
  ptsIsMain,
  save500,
  storedAmounts,
  watched,
} from './helpers/custom-currency';
import { ONBOARDED, renderApp } from './helpers/render-app';

const BUDGET = '/plan/budgets/new';
const pause = () => act(() => new Promise((resolve) => setTimeout(resolve, 300)));

afterEach(() => {
  focusManager.setFocused(undefined);
});

describe('an amount typed in a Custom Currency the app has not read (#691)', () => {
  it('stores 500 when the list is read', async () => {
    const app = watched(ptsIsMain());
    renderApp({ path: BUDGET, start: app.start });
    expect(await save500(app, 'budgets')).toEqual([500]);
  });

  it('shows the Storage Failure page, and no form, when the read of the list failed', async () => {
    const app = watched(ptsIsMain());
    app.control.failReads = LIST_READ;
    renderApp({ path: BUDGET, start: app.start });

    expect(
      await screen.findByRole('heading', { name: "Exospine can't open its storage" }),
    ).toBeInTheDocument();
    expect(screen.getByText('disk read failed')).toBeInTheDocument();
    expect(newForm('budgets')).not.toBeInTheDocument();
    expect(await storedAmounts(app, 'budgets')).toEqual([]);
  });

  it.each([
    ['budgets', BUDGET],
    ['goals', '/plan/goals/new'],
  ] as const)(
    'shows no form for %s until the list is read, then stores 500',
    async (table, path) => {
      const app = watched(ptsIsMain());
      const reads = listReads();
      const held = heldRead();
      app.control.holdReads = { match: reads.match, until: held.until };
      renderApp({ path, start: app.start });

      await reads.wasTried();
      await pause();
      expect(newForm(table)).not.toBeInTheDocument();
      app.control.holdReads = null;
      held.release();

      expect(await save500(app, table)).toEqual([500]);
    },
  );

  it('opens beside rows with bad decimals or a bad code, and stores 500', async () => {
    const app = watched([...ptsIsMain(), custom('bad', 'BAD', 99), custom('odd', '??', 2)]);
    renderApp({ path: BUDGET, start: app.start });
    expect(await save500(app, 'budgets')).toEqual([500]);
  });

  it('opens beside a row with a time too big to read exactly, and stores 500', async () => {
    const nanoseconds = {
      sql: `UPDATE custom_currencies SET created_at = 1700000000000000000,
        updated_at = 1700000000000000000 WHERE id = 'big'`,
    };
    const app = watched([...ptsIsMain(), custom('big', 'BIG', 2), nanoseconds]);
    renderApp({ path: BUDGET, start: app.start });
    expect(await save500(app, 'budgets')).toEqual([500]);
  });

  it('keeps the open form and the list when a later read fails', async () => {
    const app = watched(ptsIsMain());
    renderApp({ path: BUDGET, start: app.start });
    const user = await fillForm('budgets');

    const reads = listReads();
    app.control.failReads = reads.match;
    act(() => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });
    await reads.wasTried();
    await pause();

    expect(newForm('budgets')).toBeInTheDocument();
    expect(await pressSaveAndRead(app, 'budgets', user)).toEqual([500]);
  });
});

describe('a Backup with two spellings of one code (#691)', () => {
  it('leaves the decimals of the other Custom Currencies alone', async () => {
    const app = watched([...ONBOARDED, custom('gld', 'GLD', 8), custom('pts', 'PTS', 0)]);
    await app.start();
    const database = app.database();
    const file = await buildBackupSnapshot(database.client);
    const rows = file.data.custom_currencies;
    const again = rows.filter((row) => row.id === 'pts');
    const data = {
      ...file.data,
      custom_currencies: [...rows, ...again.map((row) => ({ ...row, id: 'pts2', code: 'pts' }))],
    };
    const checksum = await computeBackupChecksum(data);
    const rawText = JSON.stringify({ ...file, data, checksum });
    expect((await restoreBackupSnapshot(database, { rawText })).ok).toBe(true);
    const list = await listCustomCurrencies(database.client);
    expect(list).toHaveLength(3);
    expect(currencyLookup(registryWithFallback(list))('GLD' as CurrencyCode).exponent).toBe(8);
  });
});
