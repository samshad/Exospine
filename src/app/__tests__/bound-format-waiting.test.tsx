import { entrySeed } from '@/db/testing';
import { setFormattingSettingsStatements } from '@/db/repositories/settings-repository';
import { type MinorUnits, utcMillis } from '@/domain';
import { deviceNow } from '@/shared/lib/device-clock';
import { moneyText } from '@/test/money-text';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { openKeptApp } from './helpers/kept-app';
import { dec } from './helpers/ledger-seed';
import { endSummaryDay, startSummaryDay } from './helpers/summary-screen';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const NAMES = ['Low', 'Middle', 'High'];
const SEED = entrySeed([
  dec('Low', '2026-12-03', { amount: 4900 as MinorUnits }),
  dec('Middle', '2026-12-04', { amount: 120_000 as MinorUnits }),
  dec('High', '2026-12-05', { amount: 600_000 as MinorUnits }),
]);
const COMMA = '1.234,56';
const POINT = '1,234.56';

type App = Awaited<ReturnType<typeof openKeptApp>>;

const press = async (app: App, name: string | RegExp) =>
  app.user.click(await screen.findByRole('button', { name }));

async function applyMinimum(app: App, text: string) {
  await press(app, /^More filters/);
  const panel = await screen.findByRole('dialog', { name: 'Filters' });
  const field = await within(panel).findByLabelText('Minimum');
  await app.user.clear(field);
  await app.user.type(field, text);
  await app.user.click(within(panel).getByRole('button', { name: 'Apply' }));
  await waitFor(() => {
    expect(screen.queryByRole('dialog')).toBeNull();
  });
}

/** Rows, total and chip all stand for the same amount. */
async function listIs(names: readonly string[], chip: string, expense: string) {
  await waitFor(() => {
    expect(screen.getByRole('button', { name: /^Remove filter: / })).toHaveAccessibleName(
      `Remove filter: Amount: from ${chip}`,
    );
    const shown = NAMES.filter(
      (name) => screen.queryByRole('checkbox', { name: `Select ${name}` }) !== null,
    );
    expect(shown).toEqual(names);
    expect(screen.getByRole('group', { name: 'Summary' })).toHaveTextContent(
      moneyText(`Expense $${expense} CAD`),
    );
  });
}

/** Selects one row, presses Select all, and clears the selection again. */
async function selectAllTakes(app: App, count: number) {
  await app.user.click(await screen.findByRole('checkbox', { name: 'Select High' }));
  await press(app, 'Select all');
  await app.settle();
  expect(screen.getByText(/^\d+ selected/)).toHaveTextContent(new RegExp(`^${String(count)} `));
  await app.user.keyboard('{Escape}');
}

/** Entries with Minimum "50,00" under 1.234,56, while a change to 1,234.56 waits to be saved. */
async function openWaiting() {
  const app = await openKeptApp('/settings/formatting', SEED);
  await press(app, COMMA);
  await waitFor(() => {
    expect(screen.getByRole('button', { name: COMMA })).toHaveAttribute('aria-pressed', 'true');
  });
  await app.go('/entries');
  await applyMinimum(app, '50,00');
  await listIs(['Middle', 'High'], '50,00', '7.200,00');
  await app.go('/settings/formatting');
  await screen.findByRole('button', { name: POINT });
  app.refuse();
  await press(app, POINT);
  await waitFor(() => {
    expect(app.unsaved()).toBe(1);
  });
  await app.go(-1);
  return app;
}

/** The change is in the database, but the screen was not told yet: another save still fails. */
const landUntold = (app: App) =>
  app.meanwhile(
    setFormattingSettingsStatements(
      { customNumberFormat: true, thousandsSeparator: ',', decimalSeparator: '.' },
      utcMillis(deviceNow()),
    ),
  );

beforeEach(() => {
  startSummaryDay();
});
afterEach(() => {
  endSummaryDay();
});

describe('a number format that waits lands while Entries with a bound is open', () => {
  it('keeps rows, total, chip and Select all on the old amount', async () => {
    const app = await openWaiting();
    await listIs(['Middle', 'High'], '50,00', '7.200,00');
    await selectAllTakes(app, 2);
    await app.mend();
    await listIs(['Middle', 'High'], '50.00', '7,200.00');
    await selectAllTakes(app, 2);
  });

  it('Select all takes the old amount before the screen knows the new format', async () => {
    const app = await openWaiting();
    await landUntold(app);
    await listIs(['Middle', 'High'], '50,00', '7.200,00');
    await selectAllTakes(app, 2);
    await app.mend();
    await listIs(['Middle', 'High'], '50.00', '7,200.00');
    await selectAllTakes(app, 2);
  });

  it('reads a bound typed in that moment in the marks on the screen', async () => {
    const app = await openWaiting();
    await landUntold(app);
    await applyMinimum(app, '49,50');
    await listIs(['Middle', 'High'], '49,50', '7.200,00');
    await selectAllTakes(app, 2);
    await app.mend();
    await listIs(['Middle', 'High'], '49.50', '7,200.00');
    await selectAllTakes(app, 2);
  });
});
