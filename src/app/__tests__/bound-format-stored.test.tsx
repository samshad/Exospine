import { createSavedReportStatements } from '@/db/repositories/saved-reports-repository';
import {
  CUSTOM_REPORT_STATE_VERSION,
  type CustomReportState,
  customReportStateJson,
  DEFAULT_VIEW_SETTINGS,
  EMPTY_REPORT_FILTER,
  type NumberMarks,
  type ReportFilter,
  type SavedReportId,
  utcMillis,
} from '@/domain';
import { mockMediaWidth } from '@/test/mock-media-width';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';
import { endSummaryDay, startSummaryDay, startWritten } from './helpers/summary-screen';
import { TAX_ON } from './helpers/tax-entry-seed';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const COMMA: NumberMarks = { thousands: '.', decimal: ',' };
const DOT: NumberMarks = { thousands: ',', decimal: '.' };
const PATH = '/reports/custom/r1';

/** Today's format is 1.234,56; the first format change was away from 1,234.56. */
const FORMAT = [
  ['customNumberFormat', 'true'],
  ['thousandsSeparator', '.'],
  ['decimalSeparator', ','],
  [
    'olderTypedMarks',
    JSON.stringify({ customNumberFormat: null, thousandsSeparator: null, decimalSeparator: null }),
  ],
].map((params) => ({
  sql: 'INSERT INTO synced_settings (key, value, updated_at) VALUES (?, ?, 1)',
  params,
}));

const stateWith = (filter: Partial<ReportFilter>): CustomReportState => ({
  version: CUSTOM_REPORT_STATE_VERSION,
  filter: { ...EMPTY_REPORT_FILTER, ...filter },
  view: DEFAULT_VIEW_SETTINGS,
});
const report = (filter: Partial<ReportFilter>) =>
  createSavedReportStatements(
    {
      id: 'r1' as SavedReportId,
      name: 'Big ones',
      state: stateWith(filter),
      sortOrder: 0,
      createdAt: utcMillis(1),
      updatedAt: utcMillis(1),
    },
    utcMillis(1),
  );

const minimum = () => screen.findByLabelText('Minimum');
const press = (user: UserEvent, name: string) => user.click(screen.getByRole('button', { name }));

async function open(path: string, filter: Partial<ReportFilter> = {}) {
  const start = memoryStart([...ONBOARDED, TAX_ON, ...FORMAT, ...report(filter)]);
  let opened: Awaited<ReturnType<typeof start>> | undefined;
  const { router } = renderApp({
    path,
    historyKey: 'k1',
    start: async () => (opened ??= await start()),
  });
  await minimum();
  await startWritten(router);
  const query = async (sql: string) => {
    if (opened?.kind !== 'ready') throw new Error('database not ready');
    return opened.database.client.query<{ name: string; state: string }>(sql);
  };
  /** Minimum, or the tax rate when only that is typed, and marks of one stored state. */
  const bound = (text: string | undefined) => {
    const { filter: kept } = JSON.parse(text ?? '{"filter":{}}') as {
      filter: Partial<ReportFilter>;
    };
    const rate = kept.tax?.kind === 'rate' ? kept.tax.rateText : undefined;
    return [kept.minAmount === '' ? rate : kept.minAmount, kept.typedMarks];
  };
  return {
    router,
    user: userEvent.setup({ advanceTimers: vi.advanceTimersByTime }),
    savedBound: async (name: string) => {
      const rows = await query('SELECT name, filter AS state FROM saved_reports');
      return bound(rows.find((row) => row.name === name)?.state);
    },
    lastBound: async () => {
      const rows = await query(
        "SELECT key AS name, value AS state FROM device_preferences WHERE key = 'customReportLast'",
      );
      return bound(rows[0]?.state);
    },
  };
}

const typeMinimum = async (text: string) => {
  fireEvent.change(await minimum(), { target: { value: text } });
  await waitFor(async () => {
    expect(await minimum()).toHaveValue(text);
  });
};

async function saveAs(user: UserEvent, name: string) {
  const dialog = await screen.findByRole('dialog');
  fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: name } });
  await user.click(within(dialog).getByRole('button', { name: 'Save' }));
  await screen.findByRole('heading', { level: 1, name });
}

/** Lets the opened page settle, so an "Edited" that comes late is seen too. */
const settle = () => act(() => vi.advanceTimersByTimeAsync(500));

beforeEach(() => {
  startSummaryDay();
  mockMediaWidth(1280);
});
afterEach(() => {
  endSummaryDay();
});

describe('a typed bound is stored with the marks of today', () => {
  it('in the last unsaved report and after Save Report', async () => {
    const app = await open('/reports/custom');
    await typeMinimum('50,00');
    await waitFor(async () => {
      expect(await app.lastBound()).toEqual(['50,00', COMMA]);
    });
    await press(app.user, 'Save Report');
    await saveAs(app.user, 'Fresh');
    expect(await app.savedBound('Fresh')).toEqual(['50,00', COMMA]);
    expect(await minimum()).toHaveValue('50,00');
  });

  it('after Save Changes', async () => {
    const app = await open(PATH);
    await typeMinimum('50,00');
    await press(app.user, 'Save Changes');
    await screen.findByText('Updated "Big ones".');
    expect(await app.savedBound('Big ones')).toEqual(['50,00', COMMA]);
    expect(await minimum()).toHaveValue('50,00');
  });

  it('after Save as new…', async () => {
    const app = await open(PATH);
    await typeMinimum('50,00');
    await press(app.user, 'Save as new…');
    await saveAs(app.user, 'Copy');
    expect(await app.savedBound('Copy')).toEqual(['50,00', COMMA]);
    expect(await minimum()).toHaveValue('50,00');
  });
});

describe('"Edited" after a format change', () => {
  it('shows when "50,00" becomes "5000"', async () => {
    await open(PATH, { minAmount: '50,00', typedMarks: COMMA });
    await settle();
    expect(screen.queryByText('Edited')).toBeNull();
    await typeMinimum('5000');
    expect(await screen.findByText('Edited')).toBeVisible();
  });

  it.each([
    ['with marks', { minAmount: '50.00', typedMarks: DOT }],
    ['without marks', { minAmount: '50.00' }],
  ])('does not show for a report stored %s', async (_name, filter) => {
    await open(PATH, filter);
    await settle();
    expect(await minimum()).toHaveValue('50,00');
    expect(screen.queryByText('Edited')).toBeNull();
  });

  it('does not show, nor the "saved version" line, with an older base in the tab session', async () => {
    const filter = { minAmount: '50.00', typedMarks: DOT };
    window.sessionStorage.setItem(
      'reports-custom:k1',
      JSON.stringify({
        search: '',
        minAmount: '50.00',
        maxAmount: '',
        rateText: '',
        typedMarks: DOT,
        base: customReportStateJson(stateWith(filter)),
      }),
    );
    await open(`${PATH}?period=rp-this-month&view=list`, filter);
    await settle();
    expect(await minimum()).toHaveValue('50,00');
    expect(screen.queryByText('Edited')).toBeNull();
    expect(screen.queryByText(/^This saved report changed/)).toBeNull();
  });
});

it('reads a tab session from before the update with the older marks', async () => {
  window.sessionStorage.setItem(
    'reports-custom:k1',
    JSON.stringify({ search: '', minAmount: '1,234.50', maxAmount: '', rateText: '' }),
  );
  await open('/reports/custom?period=rp-this-month&view=list');
  expect(await minimum()).toHaveValue('1.234,50');
});

describe('a typed tax rate as the only typed text', () => {
  const rateField = () => screen.findByLabelText('Rate (%)');
  const rateOf = (rateText: string) => ({ tax: { kind: 'rate', rateText } as const });
  const typeRate = async (user: UserEvent, text: string) => {
    await user.click(await screen.findByRole('radio', { name: 'Specific rate' }));
    fireEvent.change(await rateField(), { target: { value: text } });
    await waitFor(async () => {
      expect(await rateField()).toHaveValue(text);
    });
  };

  it('is stored with the marks of today in the last unsaved report and after Save Report', async () => {
    const app = await open('/reports/custom');
    await typeRate(app.user, '7,5');
    await waitFor(async () => {
      expect(await app.lastBound()).toEqual(['7,5', COMMA]);
    });
    await press(app.user, 'Save Report');
    await saveAs(app.user, 'Fresh');
    expect(await app.savedBound('Fresh')).toEqual(['7,5', COMMA]);
  });

  it.each([
    ['with marks', { ...rateOf('7.5'), typedMarks: DOT }],
    ['without marks', rateOf('7.5')],
  ])('opens a report stored %s unchanged, until another rate is typed', async (_name, filter) => {
    const app = await open(PATH, filter);
    await settle();
    expect(await rateField()).toHaveValue('7,5');
    expect(screen.getByRole('button', { name: 'Remove filter: Tax rate: 7,5%' })).toBeVisible();
    expect(screen.queryByText('Edited')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Save Changes' })).toBeNull();
    await typeRate(app.user, '8,5');
    expect(await screen.findByText('Edited')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Save Changes' })).toBeVisible();
  });

  it.each([
    ['with marks', { typedMarks: DOT }],
    ['from before the update', {}],
  ])('comes back after a Reload in a tab session %s', async (_name, marks) => {
    const filter = { ...rateOf('7.5'), ...marks };
    window.sessionStorage.setItem(
      'reports-custom:k1',
      JSON.stringify({
        ...{ search: '', minAmount: '', maxAmount: '', rateText: '7.5' },
        ...marks,
        base: customReportStateJson(stateWith(filter)),
      }),
    );
    await open(`${PATH}?period=rp-this-month&tax=rate&view=list`, filter);
    await settle();
    expect(await rateField()).toHaveValue('7,5');
    expect(screen.queryByText('Edited')).toBeNull();
    expect(screen.queryByText(/^This saved report changed/)).toBeNull();
  });

  it('keeps a bound typed under an older format when a rate is typed today', async () => {
    const app = await open(PATH, { minAmount: '50.00', typedMarks: DOT });
    await typeRate(app.user, '8,5');
    await press(app.user, 'Save Changes');
    await screen.findByText('Updated "Big ones".');
    expect(await app.savedBound('Big ones')).toEqual(['50,00', COMMA]);
    expect(await minimum()).toHaveValue('50,00');
    expect(await rateField()).toHaveValue('8,5');
  });
});
