import type { Statement } from '@/db';
import { entrySeed } from '@/db/testing';
import type { MinorUnits, NumberMarks } from '@/domain';
import { SUMMARY_TEXT } from '@/shared/lib/common-texts';
import { act, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { controlledStart } from './helpers/controlled-start';
import { dec } from './helpers/ledger-seed';
import { ONBOARDED, renderApp } from './helpers/render-app';
import { endSummaryDay, openSummary, startSummaryDay } from './helpers/summary-screen';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

/** Only the read of the formatting settings asks for this many keys. */
const SETTINGS_READ = /FROM synced_settings WHERE key IN \((\?, ?){8}/;
const SPACE_COMMA: NumberMarks = { thousands: ' ', decimal: ',' };
const DOT_COMMA: NumberMarks = { thousands: '.', decimal: ',' };

const seedIn = (marks: NumberMarks): Statement[] => [
  ...ONBOARDED,
  ...[
    ['customNumberFormat', 'true'],
    ['thousandsSeparator', marks.thousands],
    ['decimalSeparator', marks.decimal],
  ].map((params) => ({
    sql: 'INSERT INTO synced_settings (key, value, updated_at) VALUES (?, ?, 1)',
    params,
  })),
  ...entrySeed([
    dec('Low', '2026-12-03', { amount: 4900 as MinorUnits }),
    dec('High', '2026-12-05', { amount: 200_000_000 as MinorUnits }),
  ]),
];

/** The only filter is a Minimum, as this tab kept it. */
function keepMinimum(minAmount: string, typedMarks?: NumberMarks) {
  window.sessionStorage.setItem(
    'entries-filter:k1',
    JSON.stringify({ search: '', minAmount, maxAmount: '', typedMarks }),
  );
}

const button = (name: string) => screen.queryByRole('button', { name });
const row = (title: string) => screen.queryByRole('checkbox', { name: `Select ${title}` });
const totalsLine = () => screen.queryByRole('group', { name: SUMMARY_TEXT });

async function isFiltered() {
  await waitFor(() => {
    expect(row('High')).toBeVisible();
    expect(row('Low')).toBeNull();
  });
  await waitFor(() => {
    expect(button('More filters (1)')).toBeVisible();
    expect(button('Reset')).toBeVisible();
    expect(totalsLine()).toHaveTextContent(/Expense/);
  });
}

async function isNotFiltered() {
  await waitFor(() => {
    expect(row('High')).toBeVisible();
    expect(row('Low')).toBeVisible();
  });
  expect(button('More filters')).toBeVisible();
  expect(button('Reset')).toBeNull();
  expect(totalsLine()).toBeNull();
}

beforeEach(() => {
  startSummaryDay();
});
afterEach(() => {
  endSummaryDay();
});

it('the Filters button of a report counts a bound as its list reads it', async () => {
  window.sessionStorage.setItem(
    'reports-ledger:k1',
    JSON.stringify({
      scope: null,
      panel: '',
      minAmount: '1 234,50',
      maxAmount: '',
      typedMarks: SPACE_COMMA,
    }),
  );
  openSummary('/reports/monthly-ledger?month=2026-12', seedIn(SPACE_COMMA));
  expect(await screen.findByRole('button', { name: 'Filters (1)' })).toBeVisible();
  expect(await screen.findByRole('button', { name: /High/ })).toBeVisible();
  expect(screen.queryByRole('button', { name: /Low/ })).toBeNull();
});

describe('Entries with an amount bound as its only filter', () => {
  it.each([
    ['1 234,50', SPACE_COMMA],
    ['1.000.000', DOT_COMMA],
  ])('says that %s filters the list', async (text, marks) => {
    keepMinimum(text, marks);
    openSummary('/entries', seedIn(marks));
    await isFiltered();
  });

  it('counts nothing for a bound that reads only with other marks', async () => {
    keepMinimum('1,234.50', SPACE_COMMA);
    openSummary('/entries', seedIn(SPACE_COMMA));
    await isNotFiltered();
  });

  it('counts as the list reads it before and after the number format is known', async () => {
    // Kept before the update, so without marks of its own.
    keepMinimum('1 234,50');
    const { control, start } = controlledStart(seedIn(SPACE_COMMA));
    let release = (): void => undefined;
    control.holdReads = {
      match: SETTINGS_READ,
      until: new Promise<void>((resolve) => {
        release = resolve;
      }),
    };
    renderApp({ path: '/entries', historyKey: 'k1', start });
    await isNotFiltered();
    control.holdReads = null;
    await act(async () => {
      release();
      await Promise.resolve();
    });
    await isFiltered();
  });

  it('counts as the list reads it when the number format cannot be read', async () => {
    keepMinimum('1 234,50', SPACE_COMMA);
    const { control, start } = controlledStart(seedIn(SPACE_COMMA));
    control.failReads = SETTINGS_READ;
    renderApp({ path: '/entries', historyKey: 'k1', start });
    await isFiltered();
  });
});
