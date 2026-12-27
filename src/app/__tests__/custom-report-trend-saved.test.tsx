import type { Database } from '@/db';
import { createSavedReportStatements } from '@/db/repositories/saved-reports-repository';
import { entrySeed } from '@/db/testing';
import {
  CUSTOM_REPORT_STATE_VERSION,
  DEFAULT_VIEW_SETTINGS,
  EMPTY_REPORT_FILTER,
  parseCustomReportStateText,
  type ReportViewSettings,
  type SavedReportId,
  utcMillis,
} from '@/domain';
import { mockMediaWidth } from '@/test/mock-media-width';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { dec } from './helpers/ledger-seed';
import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';
import { endSummaryDay, startSummaryDay, startWritten } from './helpers/summary-screen';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const TREND: ReportViewSettings = { ...DEFAULT_VIEW_SETTINGS, view: 'trend' };
const row = (view: ReportViewSettings, period: 'this-month' | 'all-time') =>
  createSavedReportStatements(
    {
      id: 'r1' as SavedReportId,
      name: 'Q4 Clinic',
      state: {
        version: CUSTOM_REPORT_STATE_VERSION,
        filter: { ...EMPTY_REPORT_FILTER, period: { kind: 'rolling', preset: period } },
        view,
      },
      sortOrder: 0,
      createdAt: utcMillis(1),
      updatedAt: utcMillis(1),
    },
    utcMillis(1),
  );
const BASE = [
  ...ONBOARDED,
  ...entrySeed([dec('Coffee', '2026-12-03'), dec('Ancient', '2024-01-05')]),
];
const PATH = '/reports/custom/r1';

beforeEach(() => {
  startSummaryDay();
  mockMediaWidth(1280);
});
afterEach(() => {
  vi.restoreAllMocks();
  endSummaryDay();
});

function open(seed: Parameters<typeof memoryStart>[0]) {
  const base = memoryStart(seed);
  let database: Database | undefined;
  const start = async () => {
    const result = await base();
    if (result.kind === 'ready') database = result.database;
    return result;
  };
  const rendered = renderApp({ path: PATH, historyKey: 'k1', start });
  const stored = async () => {
    const rows = await database?.client.query<{ filter: string }>(
      "SELECT filter FROM saved_reports WHERE id = 'r1'",
    );
    return parseCustomReportStateText(rows?.[0]?.filter);
  };
  return { ...rendered, stored, user: userEvent.setup({ advanceTimers: vi.advanceTimersByTime }) };
}
const edited = () => screen.findByText('Edited');
const noEdit = () =>
  waitFor(() => {
    expect(screen.queryByText('Edited')).toBeNull();
  });

describe('Trend in a Saved Report', () => {
  it('shows a saved Day over a year as Auto, and Save Changes keeps Day after a mode change (B2)', async () => {
    const { user, router, stored } = open([
      ...BASE,
      ...row({ ...TREND, showBy: 'day' }, 'all-time'),
    ]);
    const showBy = await screen.findByRole('combobox', { name: 'Show by' });
    await startWritten(router);
    expect(showBy).toHaveTextContent('Auto');
    await user.click(screen.getByRole('radio', { name: 'Net only' }));
    await edited();
    await user.click(screen.getByRole('button', { name: 'Save Changes' }));
    await noEdit();
    const view = (await stored())?.view;
    expect(view?.trendMode).toBe('net');
    expect(view?.showBy).toBe('day');
  });

  it('shows a stored Tax mode as Income & expenses while Tax is off, and Save Changes keeps it', async () => {
    const { user, router, stored } = open([
      ...BASE,
      ...row({ ...TREND, trendMode: 'tax' }, 'this-month'),
    ]);
    await screen.findByRole('combobox', { name: 'Show by' });
    await startWritten(router);
    expect(screen.getByRole('radio', { name: 'Income & expenses' })).toBeChecked();
    expect(screen.queryByRole('radio', { name: 'Tax' })).toBeNull();
    expect(await screen.findByRole('group', { name: 'Income & expenses (CAD)' })).toBeVisible();
    await user.click(screen.getByRole('combobox', { name: 'Show by' }));
    await user.click(await screen.findByRole('option', { name: 'Week' }));
    await edited();
    await user.click(screen.getByRole('button', { name: 'Save Changes' }));
    await noEdit();
    const view = (await stored())?.view;
    expect(view?.trendMode).toBe('tax');
    expect(view?.showBy).toBe('week');
  });

  it('shows Edited for a Trend mode change and Revert restores it', async () => {
    const { user, router } = open([...BASE, ...row(TREND, 'this-month')]);
    await screen.findByRole('combobox', { name: 'Show by' });
    await startWritten(router);
    await user.click(screen.getByRole('radio', { name: 'Net only' }));
    await edited();
    expect(await screen.findByRole('group', { name: 'Net only (CAD)' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Revert' }));
    await noEdit();
    expect(screen.getByRole('radio', { name: 'Income & expenses' })).toBeChecked();
  });

  it('keeps the Trend settings through Clear all', async () => {
    const { user, router } = open([...BASE, ...row(TREND, 'this-month')]);
    await screen.findByRole('combobox', { name: 'Show by' });
    await startWritten(router);
    await user.click(screen.getByRole('radio', { name: 'Net only' }));
    const [clearAll] = await screen.findAllByRole('button', { name: 'Clear all' });
    if (!clearAll) throw new Error('no Clear all button');
    await user.click(clearAll);
    await waitFor(() => {
      expect(screen.getByRole('radio', { name: 'Net only' })).toBeChecked();
    });
    expect(screen.getByRole('radio', { name: 'Trend' })).toBeChecked();
  });
});
