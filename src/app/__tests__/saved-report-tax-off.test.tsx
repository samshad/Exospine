import type { Database } from '@/db';
import { createSavedReportStatements } from '@/db/repositories/saved-reports-repository';
import { entrySeed } from '@/db/testing';
import {
  CUSTOM_REPORT_STATE_VERSION,
  type CustomReportState,
  DEFAULT_VIEW_SETTINGS,
  EMPTY_REPORT_FILTER,
  type MinorUnits,
  type ReportFilter,
  type SavedReportId,
  utcMillis,
} from '@/domain';
import { mockMediaWidth } from '@/test/mock-media-width';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { dec } from './helpers/ledger-seed';
import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';
import { endSummaryDay, startSummaryDay, startWritten } from './helpers/summary-screen';
import { TAX_ON } from './helpers/tax-entry-seed';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const stateOf = (filter: Partial<ReportFilter>): CustomReportState => ({
  version: CUSTOM_REPORT_STATE_VERSION,
  filter: { ...EMPTY_REPORT_FILTER, ...filter },
  view: DEFAULT_VIEW_SETTINGS,
});
const report = (id: string, name: string, filter: Partial<ReportFilter>) =>
  createSavedReportStatements(
    {
      id: id as SavedReportId,
      name,
      state: stateOf(filter),
      sortOrder: 0,
      createdAt: utcMillis(1),
      updatedAt: utcMillis(1),
    },
    utcMillis(1),
  );
const ENTRIES = entrySeed([
  dec('Coffee', '2026-12-03'),
  dec('Taxed', '2026-12-06', { taxRate: 13000 as never, taxAmount: 130 as MinorUnits }),
]);
const SEED = [...ONBOARDED, ...ENTRIES, ...report('r1', 'Tax report', { tax: { kind: 'with' } })];
const PATH = '/reports/custom/r1';
const NOTE = 'This report has tax settings that are not used while Tax is off.';

beforeEach(() => {
  startSummaryDay();
  mockMediaWidth(1280);
});
afterEach(() => {
  endSummaryDay();
});

/** The app at `path`, with the database kept so a test can read what was stored. */
function open(seed = SEED, path = PATH) {
  const base = memoryStart(seed);
  let database: Database | undefined;
  const start = async () => {
    const result = await base();
    if (result.kind === 'ready') database = result.database;
    return result;
  };
  const rendered = renderApp({ path, historyKey: 'k1', start });
  const stored = async () => {
    const rows = await database?.client.query<{ filter: string }>(
      "SELECT filter FROM saved_reports WHERE id = 'r1'",
    );
    return rows?.[0]?.filter ?? '';
  };
  return { ...rendered, user: userEvent.setup({ advanceTimers: vi.advanceTimersByTime }), stored };
}

describe('a Saved Report with tax settings while Tax is off (stories 127 to 129)', () => {
  it('shows the note, applies no tax narrowing, and "Turn on Tax" turns Tax on with its toast', async () => {
    const { user } = open();
    expect(await screen.findByText(NOTE)).toBeVisible();
    // Tax off: the "with tax" choice is kept but narrows nothing, so both Entries show.
    expect(await screen.findByText('Coffee')).toBeVisible();
    expect(screen.getByText('Taxed')).toBeVisible();

    const turnOn = screen.getByRole('button', { name: 'Turn on Tax' });
    await waitFor(() => {
      expect(turnOn).toBeEnabled();
    });
    await user.click(turnOn);

    expect(await screen.findByText('Tax turned on.')).toBeVisible();
    await waitFor(() => {
      expect(screen.queryByText(NOTE)).toBeNull();
    });
    // The kept "with tax" choice now narrows.
    await waitFor(() => {
      expect(screen.queryByText('Coffee')).toBeNull();
    });
    expect(screen.getByText('Taxed')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Turn on Tax' })).toBeNull();
  });

  it('shows no note while Tax is on, or when the report has no tax settings', async () => {
    const on = open([...SEED, TAX_ON]);
    await screen.findByText('Taxed');
    expect(screen.queryByText(NOTE)).toBeNull();
    on.unmount();

    open([...ONBOARDED, ...ENTRIES, ...report('r1', 'Plain', {})]);
    await screen.findByText('Coffee');
    expect(screen.queryByText(NOTE)).toBeNull();
  });

  it('Save Changes while Tax is off keeps the stored tax choice (story 129)', async () => {
    const { user, stored, router } = open();
    await screen.findByText(NOTE);
    await startWritten(router);
    const [previous] = await screen.findAllByRole('button', { name: /^Previous period/ });
    if (previous === undefined) throw new Error('No period stepper');
    await waitFor(() => {
      expect(previous).toBeEnabled();
    });
    await user.click(previous);
    await user.click(await screen.findByRole('button', { name: 'Save Changes' }));
    expect(await screen.findByText('Updated "Tax report".')).toBeVisible();
    expect(await stored()).toContain('"with"');
    expect(await screen.findByText(NOTE)).toBeVisible();
  });

  it('Clear all while Tax is off keeps the tax choice, and turning Tax on narrows again', async () => {
    const seed = [
      ...ONBOARDED,
      ...ENTRIES,
      ...report('r1', 'Tax report', { tax: { kind: 'with' }, search: 'Taxed' }),
    ];
    const { user, stored, router } = open(seed);
    await screen.findByText(NOTE);
    await startWritten(router);
    const [clearAll] = await screen.findAllByRole('button', { name: 'Clear all' });
    if (clearAll === undefined) throw new Error('Clear all is missing');
    await waitFor(() => {
      expect(clearAll).toBeEnabled();
    });
    await user.click(clearAll);
    expect(await screen.findByText('Coffee')).toBeVisible();
    await user.click(await screen.findByRole('button', { name: 'Save Changes' }));
    expect(await screen.findByText('Updated "Tax report".')).toBeVisible();
    const text = await stored();
    expect(text).toContain('"with"');
    expect(text).not.toContain('Taxed');
    await user.click(screen.getByRole('button', { name: 'Turn on Tax' }));
    await waitFor(() => {
      expect(screen.queryByText('Coffee')).toBeNull();
    });
    expect(screen.getByText('Taxed')).toBeVisible();
  });

  it('wraps the note with the button under the text at 320 px', async () => {
    mockMediaWidth(320);
    open();
    const text = await screen.findByText(NOTE);
    expect(text.className).toContain('wrap-anywhere');
    const note = text.parentElement;
    if (note === null) throw new Error('The note is missing');
    expect(note.className).toContain('flex-col');
    expect(
      within(note)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Turn on Tax']);
  });
});
