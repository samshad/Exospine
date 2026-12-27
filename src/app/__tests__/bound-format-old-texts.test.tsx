import { createSavedReportStatements } from '@/db/repositories/saved-reports-repository';
import { entrySeed } from '@/db/testing';
import {
  CUSTOM_REPORT_STATE_VERSION,
  DEFAULT_VIEW_SETTINGS,
  EMPTY_REPORT_FILTER,
  type MinorUnits,
  type SavedReportId,
  utcMillis,
} from '@/domain';
import { mockMediaWidth } from '@/test/mock-media-width';
import { screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { dec } from './helpers/ledger-seed';
import { ONBOARDED } from './helpers/render-app';
import { endSummaryDay, openSummary, startSummaryDay } from './helpers/summary-screen';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const ENTRIES = entrySeed([
  dec('Low', '2026-12-03', { amount: 4900 as MinorUnits }),
  dec('Middle', '2026-12-04', { amount: 120_000 as MinorUnits }),
  dec('Upper', '2026-12-05', { amount: 200_000 as MinorUnits }),
  dec('High', '2026-12-06', { amount: 600_000 as MinorUnits }),
]);

const marksRows = (thousands: string, decimal: string) =>
  [
    ['customNumberFormat', 'true'],
    ['thousandsSeparator', thousands],
    ['decimalSeparator', decimal],
  ].map((params) => ({
    sql: 'INSERT INTO synced_settings (key, value, updated_at) VALUES (?, ?, 1)',
    params,
  }));
const FORMATS = {
  System: [],
  '1,234.56': marksRows(',', '.'),
  '1.234,56': marksRows('.', ','),
  '1 234,56': marksRows(' ', ','),
  "1'234.56": marksRows("'", '.'),
};

/** A report saved by an app that kept no marks: its Minimum is plain text. */
const reportWith = (minAmount: string) =>
  createSavedReportStatements(
    {
      id: 'r1' as SavedReportId,
      name: 'Big ones',
      state: {
        version: CUSTOM_REPORT_STATE_VERSION,
        filter: { ...EMPTY_REPORT_FILTER, minAmount },
        view: DEFAULT_VIEW_SETTINGS,
      },
      sortOrder: 0,
      createdAt: utcMillis(1),
      updatedAt: utcMillis(1),
    },
    utcMillis(1),
  );

interface Shown {
  readonly rows: readonly string[];
  /** The Expense total, digits only: 9,200.00 is "920000". */
  readonly total: string;
}
const ALL: Shown = { rows: ['Low', 'Middle', 'Upper', 'High'], total: '924900' };
const FROM_50: Shown = { rows: ['Middle', 'Upper', 'High'], total: '920000' };
const FROM_1234_50: Shown = { rows: ['Upper', 'High'], total: '800000' };
const FROM_5000: Shown = { rows: ['High'], total: '600000' };
const DOT_ERROR = 'Enter an amount like 12.50.';
const COMMA_ERROR = 'Enter an amount like 12,50.';

/** Stored text, format, what shows, chip, error of the field (null: none). Written out by hand. */
const TABLE: readonly (readonly [string, keyof typeof FORMATS, Shown, string, string | null])[] = [
  ['50', 'System', FROM_50, 'Over 50', null],
  ['50', '1,234.56', FROM_50, 'Over 50', null],
  ['50', '1.234,56', FROM_50, 'Over 50', null],
  ['50', '1 234,56', FROM_50, 'Over 50', null],
  ['50', "1'234.56", FROM_50, 'Over 50', null],
  ['50,00', 'System', FROM_5000, 'Over 50,00', null],
  ['50,00', '1,234.56', FROM_5000, 'Over 50,00', null],
  ['50,00', '1.234,56', FROM_50, 'Over 50,00', null],
  ['50,00', '1 234,56', FROM_50, 'Over 50,00', null],
  ['50,00', "1'234.56", ALL, 'Minimum not used: 50,00', DOT_ERROR],
  ['50.00', 'System', FROM_50, 'Over 50.00', null],
  ['50.00', '1,234.56', FROM_50, 'Over 50.00', null],
  ['50.00', '1.234,56', FROM_5000, 'Over 50.00', null],
  ['50.00', '1 234,56', ALL, 'Minimum not used: 50.00', COMMA_ERROR],
  ['50.00', "1'234.56", FROM_50, 'Over 50.00', null],
  ['1.234,50', 'System', ALL, 'Over 1.234,50', null],
  ['1.234,50', '1,234.56', ALL, 'Over 1.234,50', null],
  ['1.234,50', '1.234,56', FROM_1234_50, 'Over 1.234,50', null],
  ['1.234,50', '1 234,56', ALL, 'Minimum not used: 1.234,50', COMMA_ERROR],
  ['1.234,50', "1'234.56", ALL, 'Minimum not used: 1.234,50', DOT_ERROR],
];

const digitsOf = (text: string | null | undefined) => (text ?? '').replace(/\D/g, '');

beforeEach(() => {
  startSummaryDay();
  mockMediaWidth(1280);
});
afterEach(() => {
  endSummaryDay();
});

describe('the update changes nothing a saved report shows', () => {
  it.each(TABLE)(
    '"%s" saved without marks, under %s',
    async (stored, format, shown, chip, error) => {
      openSummary('/reports/custom/r1', [
        ...ONBOARDED,
        ...ENTRIES,
        ...FORMATS[format],
        ...reportWith(stored),
      ]);
      await screen.findByRole('button', { name: /^High/ });
      await waitFor(() => {
        const rows = ALL.rows.filter(
          (name) => screen.queryByRole('button', { name: new RegExp(`^${name}`) }) !== null,
        );
        expect(rows).toEqual(shown.rows);
      });
      const total = screen.getByText('Expense', { selector: 'p' }).parentElement;
      expect(digitsOf(total?.textContent)).toBe(shown.total);
      expect(screen.getByRole('button', { name: /^Remove filter: / })).toHaveAccessibleName(
        `Remove filter: ${chip}`,
      );
      const field = screen.getByLabelText('Minimum');
      expect(field).toHaveValue(stored);
      if (error === null) expect(screen.queryByText(/^Enter an amount like/)).toBeNull();
      else expect(field).toHaveAccessibleDescription(error);
      expect(screen.queryByText(/Edited/)).toBeNull();
    },
  );
});
