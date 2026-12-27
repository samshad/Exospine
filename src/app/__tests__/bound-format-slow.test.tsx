import type { Statement } from '@/db';
import { entrySeed } from '@/db/testing';
import {
  CUSTOM_REPORT_STATE_VERSION,
  customReportStateJson,
  DEFAULT_VIEW_SETTINGS,
  EMPTY_REPORT_FILTER,
  type MinorUnits,
} from '@/domain';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { controlledStart } from './helpers/controlled-start';
import { dec } from './helpers/ledger-seed';
import { ONBOARDED, renderApp } from './helpers/render-app';
import { endSummaryDay, startSummaryDay } from './helpers/summary-screen';
import { taxSeed } from './helpers/tax-entry-seed';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

/** Only the read of the formatting settings asks for this many keys. */
const SETTINGS_READ = /FROM synced_settings WHERE key IN \((\?, ?){8}/;

/** Today's format is 1.234,56 and was never changed on this Device since the update. */
const COMMA_FORMAT = [
  ['customNumberFormat', 'true'],
  ['thousandsSeparator', '.'],
  ['decimalSeparator', ','],
].map((params) => ({
  sql: 'INSERT INTO synced_settings (key, value, updated_at) VALUES (?, ?, 1)',
  params,
}));
const LAST_REPORT = {
  sql: 'INSERT INTO device_preferences (key, value) VALUES (?, ?)',
  params: [
    'customReportLast',
    customReportStateJson({
      version: CUSTOM_REPORT_STATE_VERSION,
      filter: { ...EMPTY_REPORT_FILTER, minAmount: '50,00' },
      view: DEFAULT_VIEW_SETTINGS,
    }),
  ],
};
const SEED = [
  ...ONBOARDED,
  ...COMMA_FORMAT,
  LAST_REPORT,
  ...entrySeed([
    dec('Low', '2026-12-03', { amount: 4900 as MinorUnits }),
    dec('Middle', '2026-12-04', { amount: 120_000 as MinorUnits }),
  ]),
];

function open(path: string, read: 'held' | 'failed' | 'normal', seed: readonly Statement[] = SEED) {
  const { control, start } = controlledStart(seed);
  let asked = false;
  let release = (): void => undefined;
  if (read === 'failed') control.failReads = SETTINGS_READ;
  if (read === 'held') {
    const until = new Promise<void>((resolve) => {
      release = resolve;
    });
    control.holdReads = {
      match: SETTINGS_READ,
      get until() {
        asked = true;
        return until;
      },
    };
  }
  const { router } = renderApp({ path, historyKey: 'k1', start });
  return {
    router,
    user: userEvent.setup({ advanceTimers: vi.advanceTimersByTime }),
    /** The page has asked for the settings and waits for them. */
    waiting: () =>
      waitFor(() => {
        expect(asked).toBe(true);
      }),
    release: async () => {
      control.holdReads = null;
      await act(async () => {
        release();
        await Promise.resolve();
      });
    },
  };
}

const button = (name: RegExp) => screen.findByRole('button', { name });
const minimumIn = async (name: RegExp, user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await button(name));
  return within(await screen.findByRole('dialog', { name: 'Filters' })).findByLabelText('Minimum');
};

beforeEach(() => {
  startSummaryDay();
  // Typed before the update: no marks of its own.
  window.sessionStorage.setItem(
    'entries-filter:k1',
    JSON.stringify({ search: '', minAmount: '50,00', maxAmount: '' }),
  );
});
afterEach(() => {
  vi.restoreAllMocks();
  endSummaryDay();
});

describe('while the number format is still being read', () => {
  it('Entries shuts both ways into the filter panel, then opens them', async () => {
    const { user, release } = open('/entries', 'held');
    expect(await button(/^More filters/)).toBeDisabled();
    expect(await button(/^Filter: Amount/)).toBeDisabled();
    await release();
    await waitFor(async () => {
      expect(await button(/^More filters/)).toBeEnabled();
    });
    expect(await button(/^Filter: Amount: from 50,00/)).toBeEnabled();
    expect(await minimumIn(/^Filter: Amount/, user)).toHaveValue('50,00');
  });

  it('a search typed in Entries keeps the bound as it was typed', async () => {
    const { user, release } = open('/entries', 'held');
    await button(/^More filters/);
    await user.type(screen.getByRole('textbox', { name: /^Search/ }), 'Mid');
    await release();
    expect(await button(/^Filter: Amount: from 50,00/)).toBeEnabled();
    expect(await screen.findByRole('button', { name: /Middle/ })).toBeVisible();
    expect(await minimumIn(/^More filters/, user)).toHaveValue('50,00');
  });

  it('a bound taken away in Entries leaves the other one as it was typed', async () => {
    window.sessionStorage.setItem(
      'entries-filter:k1',
      JSON.stringify({ search: '', minAmount: '50,00', maxAmount: '1.000.000,00' }),
    );
    const { user, release } = open('/entries', 'held');
    await user.click(await button(/^Remove filter: Maximum/));
    await release();
    expect(await button(/^Filter: Amount: from 50,00/)).toBeEnabled();
    expect(await screen.findByRole('checkbox', { name: 'Select Middle' })).toBeVisible();
    expect(await minimumIn(/^More filters/, user)).toHaveValue('50,00');
  });

  it.each([
    ['the Monthly Ledger', '/reports/monthly-ledger?month=2026-12', SEED],
    ['the Tax Report', '/reports/tax?period=2026-Q3&book=all', taxSeed()],
  ])('%s shuts its Filters button, then opens it', async (_, path, seed) => {
    const { release } = open(path, 'held', seed);
    expect(await button(/^Filters/)).toBeDisabled();
    await release();
    await waitFor(async () => {
      expect(await button(/^Filters/)).toBeEnabled();
    });
  });

  it('the Custom Report offers no Minimum, then one with the amount it had', async () => {
    const { release, waiting } = open('/reports/custom', 'held');
    await waiting();
    expect(screen.queryByLabelText('Minimum')).toBeNull();
    await release();
    await waitFor(() => {
      expect(screen.getByLabelText('Minimum')).toBeEnabled();
    });
    expect(screen.getByLabelText('Minimum')).toHaveValue('50,00');
  });
});

describe('when the number format cannot be read', () => {
  it('Entries leaves both ways into the filter panel open', async () => {
    open('/entries', 'failed');
    await waitFor(async () => {
      expect(await button(/^More filters/)).toBeEnabled();
    });
    expect(await button(/^Filter: Amount/)).toBeEnabled();
  });

  it('Entries still lists what its bound matches', async () => {
    window.sessionStorage.setItem(
      'entries-filter:k1',
      JSON.stringify({
        search: '',
        minAmount: '50,00',
        maxAmount: '',
        typedMarks: { thousands: '.', decimal: ',' },
      }),
    );
    open('/entries', 'failed');
    expect(await screen.findByRole('checkbox', { name: 'Select Middle' })).toBeVisible();
    expect(screen.queryByRole('checkbox', { name: 'Select Low' })).toBeNull();
  });

  it('the Custom Report leaves its Minimum open', async () => {
    open('/reports/custom', 'failed');
    await waitFor(() => {
      expect(screen.getByLabelText('Minimum')).toBeEnabled();
    });
  });
});

it('a new Custom Report writes its start once, with the bound it starts from', async () => {
  const setItem = vi.spyOn(Storage.prototype, 'setItem');
  const { router } = open('/reports/custom', 'normal');
  const seen: string[] = [];
  router.subscribe((state) => {
    seen.push(state.location.search);
  });
  await waitFor(() => {
    expect(screen.getByLabelText('Minimum')).toBeEnabled();
  });
  expect(await button(/^Filter: .*50/)).toBeVisible();
  expect(seen.filter((search) => search.includes('period='))).toHaveLength(1);
  const written = setItem.mock.calls.filter(([key]) => key.startsWith('reports-custom:'));
  // The start's new address is a new history entry: each entry keeps its text once.
  const keys = written.map(([key]) => key);
  expect(keys).toEqual([...new Set(keys)]);
  expect(written[0]?.[1]).toContain('50,00');
});
